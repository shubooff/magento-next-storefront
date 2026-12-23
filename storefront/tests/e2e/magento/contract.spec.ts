import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import {
  AddToCartDocument,
  CategoryListingDocument,
  CreateGuestCartDocument,
  PlaceCheckoutOrderDocument,
  RouteDocument,
  SetCheckoutBillingAddressDocument,
  SetCheckoutPaymentMethodDocument,
  SetGuestEmailDocument,
} from "@/lib/graphql/graphql";
import type {
  AddToCartMutation,
  CategoryListingQuery,
  CreateGuestCartMutation,
  PlaceCheckoutOrderMutation,
} from "@/lib/graphql/graphql";
import { en } from "@/messages/en";

import { uniqueEmail } from "../support/account";
import {
  ARRIVES_WITHIN_MS,
  bridgeIdle,
  startWebhookListener,
  takeBridge,
} from "../support/cache-bridge";
import {
  CATEGORY_BLOCK,
  CATEGORY_BLOCK_HEADING,
  categoryBlockId,
  openCategoryBlock,
  setCategoryBlockHeading,
} from "../support/category-block";
import { getRequests, storefrontRequest } from "../support/get-documents";
import type { StorefrontRequest } from "../support/get-documents";
import { fixtures, graphqlGet, graphqlGetResponse, graphqlPostResponse } from "../support/magento";

// What the storefront takes for granted about Magento and no other spec asserts (spec 10 section 3,
// P7-6), with the storefront's own documents: what a Magento upgrade may change without an error.
// The points other specs hold are listed in spec 10 section 3.

// Not serial: one broken assumption must not hide the next. The project runs one worker.
test.beforeAll(async () => {
  await fixtures.reset();
});

test.afterAll(async () => {
  await fixtures.reset();
});

async function pagingUid(): Promise<string> {
  const { categoryList } = await graphqlGet<{ categoryList: { uid: string }[] }>(
    'query E2ePaging { categoryList(filters: { url_path: { eq: "e2e/paging" } }) { uid } }',
  );
  const uid = categoryList[0]?.uid;
  if (!uid) throw new Error("no category e2e/paging: run shubo:e2e-fixtures:install");
  return uid;
}

/** The request by GET as the storefront sends it: Varnish's verdict and the body. */
async function get(name: string, { document, variables }: StorefrontRequest) {
  const response = await graphqlGetResponse(document, variables, name);
  expect(response.status, name).toBe(200);
  return {
    cache: response.headers.get("x-magento-cache-debug"),
    body: (await response.json()) as { data?: unknown; errors?: unknown[] },
  };
}

/** Asks until an answer comes from Varnish. Retried: the bridge purges again after an earlier save. */
async function expectHit(name: string, request: StorefrontRequest) {
  await expect(async () => {
    await get(name, request);
    expect((await get(name, request)).cache).toBe("HIT");
  }).toPass({ timeout: 20_000 });
}

test.describe("documents sent by GET", () => {
  let uid = "";
  test.beforeAll(async () => {
    uid = await pagingUid();
  });

  for (const name of Object.keys(getRequests(""))) {
    test(`${name} is answered without errors, and from Varnish the second time`, async () => {
      const request = getRequests(uid)[name]!;
      expect((await get(name, request)).body.errors).toBeUndefined();
      await expectHit(name, request);
    });
  }

  test("a price change purges the category listing that shows the product", async () => {
    const request = storefrontRequest(CategoryListingDocument, { uid, pageSize: 24 });
    const listed = async () => {
      const { cache, body } = await get("CategoryListing", request);
      const item = (body.data as CategoryListingQuery).products?.items?.find(
        (product) => product?.sku === "E2E-PAGE-01",
      );
      return { cache, price: item?.price_range.minimum_price.final_price.value };
    };
    await expectHit("CategoryListing", request);
    expect((await listed()).price).toBe(11);
    await fixtures.setPrice("E2E-PAGE-01", 12.5);
    try {
      expect(await listed()).toEqual({ cache: "MISS", price: 12.5 });
    } finally {
      await fixtures.reset();
    }
  });

  test("an unknown URL's route is null, with no error", async () => {
    const url = `no-such-page-${randomUUID()}`;
    const { body } = await get("Route", storefrontRequest(RouteDocument, { url }));
    expect(body).toEqual({ data: { route: null } });
  });
});

type Answer<T> = {
  status: number;
  data: T | null;
  categories: (string | undefined)[];
};

async function post<T>({ document, variables }: StorefrontRequest): Promise<Answer<T>> {
  const response = await graphqlPostResponse(document, variables);
  const body = (await response.json()) as {
    data?: T;
    errors?: { extensions?: { category?: string } }[];
  };
  return {
    status: response.status,
    data: body.data ?? null,
    categories: (body.errors ?? []).map((error) => error.extensions?.category),
  };
}

async function guestCart(sku: string): Promise<string> {
  const made = await post<CreateGuestCartMutation>(storefrontRequest(CreateGuestCartDocument, {}));
  const cartId = made.data?.createGuestCart?.cart?.id;
  if (!cartId) throw new Error("createGuestCart answered no cart");
  const { data, categories } = await post<AddToCartMutation>(add(cartId, sku));
  expect(categories).toEqual([]);
  expect(data?.addProductsToCart?.user_errors).toEqual([]);
  return cartId;
}

const add = (cartId: string, sku: string) =>
  storefrontRequest(AddToCartDocument, { cartId, items: [{ sku, quantity: 1 }] });

/** `placeOrder` as the checkout sends it: the order's number and token, and the refusal's codes. */
async function place(cartId: string) {
  const { status, data, categories } = await post<PlaceCheckoutOrderMutation>(
    storefrontRequest(PlaceCheckoutOrderDocument, { cartId }),
  );
  return {
    status,
    categories,
    order: data?.placeOrder?.orderV2 ?? null,
    codes: (data?.placeOrder?.errors ?? []).map((error) => error?.code),
  };
}

const refused = (code: string) => ({ status: 200, categories: [], order: null, codes: [code] });

test.describe("placeOrder", () => {
  test("a refusal is an answer of its own, with Magento's code and no order", async () => {
    // As an ID Magento makes (32 letters and digits), of no cart.
    const unknown = randomUUID().replaceAll("-", "");
    expect.soft(await place(unknown), "no such cart").toEqual(refused("CART_NOT_FOUND"));

    const cartId = await guestCart("E2E-VIRTUAL");
    expect.soft(await place(cartId), "no e-mail").toEqual(refused("GUEST_EMAIL_MISSING"));

    await post(storefrontRequest(SetGuestEmailDocument, { cartId, email: uniqueEmail("refused") }));
    expect.soft(await place(cartId), "no address").toEqual(refused("UNABLE_TO_PLACE_ORDER"));
  });

  test("an order has a number and a token, and its cart then takes nothing more", async () => {
    const cartId = await guestCart("E2E-VIRTUAL");
    const steps = [
      storefrontRequest(SetGuestEmailDocument, { cartId, email: uniqueEmail("contract") }),
      storefrontRequest(SetCheckoutBillingAddressDocument, {
        cartId,
        address: {
          address: {
            firstname: "Contract",
            lastname: "Test",
            street: ["24 Harbour Street"],
            city: "Portland",
            region: "OR",
            postcode: "97204",
            country_code: "US",
            telephone: "5035550100",
          },
        },
      }),
      storefrontRequest(SetCheckoutPaymentMethodDocument, {
        cartId,
        method: { code: "banktransfer" },
      }),
    ];
    for (const step of steps) expect((await post(step)).categories).toEqual([]);

    expect(await place(cartId)).toEqual({
      status: 200,
      categories: [],
      order: { number: expect.stringMatching(/\S/), token: expect.stringMatching(/\S/) },
      codes: [],
    });
    expect.soft(await place(cartId), "again").toEqual(refused("CART_NOT_ACTIVE"));
    // The category lib/cart/errors.ts reads as "the cart is gone".
    const added = await post<AddToCartMutation>(add(cartId, "E2E-VIRTUAL"));
    expect.soft(added.categories).toEqual(["graphql-no-such-entity"]);
    expect.soft(added.data?.addProductsToCart ?? null).toBeNull();
  });
});

test.describe("the cache bridge's webhook", () => {
  let listener: Awaited<ReturnType<typeof startWebhookListener>>;

  test.beforeAll(async () => {
    // Another worktree's run may hold the bridge for about two minutes.
    test.setTimeout(240_000);
    listener = await startWebhookListener();
    await takeBridge(listener.port);
    await bridgeIdle();
  });

  test.afterAll(async () => {
    if (!listener) return;
    try {
      await bridgeIdle();
    } finally {
      try {
        await fixtures.cacheBridgePort(0, listener.port);
      } finally {
        await listener.close();
      }
    }
  });

  /** The tags `change` sends, once the bridge has nothing left; every delivery is one we accept. */
  async function tagsOf(change: () => Promise<void>) {
    listener.deliveries.length = 0;
    await change();
    await expect
      .poll(() => listener.deliveries.length, { timeout: ARRIVES_WITHIN_MS })
      .toBeGreaterThan(0);
    await bridgeIdle();
    const immediate = new Set<string>();
    const others = new Set<string>();
    for (const { signature, payload } of listener.deliveries) {
      expect(signature).toBe("ok");
      if (payload?.mode !== "tags") throw new Error(`not a batch of tags: ${payload?.mode}`);
      for (const tag of payload.immediate) immediate.add(tag);
      for (const tag of payload.others) others.add(tag);
    }
    return { immediate: [...immediate], others: [...others] };
  }

  test("a product save sends the product's tag and its SKU's", async () => {
    test.setTimeout(90_000);
    const { id } = await fixtures.product("E2E-SIMPLE");
    const tags = await tagsOf(async () => {
      await fixtures.save("E2E-SIMPLE");
    });
    expect(tags.others).toEqual(expect.arrayContaining([`cat_p_${id}`, "sku:e2e-simple"]));
    expect(tags.immediate).toEqual([]);
  });

  test("publishing a CMS block sends its ID's tag and its identifier's, to expire at once", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const id = await categoryBlockId();
    const editor = await openCategoryBlock(page, id);
    const publish = async (heading: string) => {
      await setCategoryBlockHeading(page, heading);
      await editor.publish.click();
      await expect(editor.notice).toContainText(en.editor.publishedAs);
    };
    try {
      const tags = await tagsOf(() => publish(`${CATEGORY_BLOCK_HEADING}, contract`));
      expect(tags.immediate).toEqual(
        expect.arrayContaining([`cms_b_${id}`, `cms_b_${CATEGORY_BLOCK}`]),
      );
    } finally {
      await publish(CATEGORY_BLOCK_HEADING);
    }
  });
});
