// The acceptance examples of spec 04, section 4.4: one block of each type (two product grids, one per
// source, and two blocks nested in Columns), and of each option of #332 (D-241, D-242), with Shubo_E2eFixtures' products and categories. The
// unit tests validate and render it; the browser tests open it in the editor canvas and on a CMS page.
// Entity IDs are local Magento's, as in the recordings (`e2e/types` is category 37, `e2e/paging` 38,
// `e2e-cms` page 10); render reads by SKU and UID, so another install's IDs would change nothing.

// P3-7's image field stores uploads under wysiwyg/storefront/; no such file exists on local Magento,
// so the browser tests check the image's URL, not its pixels.
// The Hero's background loop: no file on local Magento either; the browser tests serve
// tests/fixtures/media/hero-loop.webm (2 s, 160 × 120, VP8) at its media URL.
export const HERO_VIDEO = { path: "wysiwyg/storefront/e2e/hero-loop.webm" };

const IMAGE = {
  path: "wysiwyg/storefront/e2e/linen-edit.png",
  width: 800,
  height: 1000,
  alt: "A floral scarf",
};

export const TYPES = { uid: "Mzc=", id: 37, name: "E2E product types", url_path: "e2e/types" };
export const PAGING = { uid: "Mzg=", id: 38, name: "E2E paging", url_path: "e2e/paging" };

/** The visible text each block's example shows, for the tests to find it by. */
export const ACCEPTANCE = {
  usp: "Free delivery over $100",
  heroTitle: "The Linen Edit",
  heroPrimary: "Shop the types",
  heroSecondary: "See the simple product",
  brandsHeading: "Our brands",
  tilesHeading: "Shop by category",
  carouselHeading: "New in",
  carouselViewAll: "View all",
  bannerHeading: "Sale",
  bannerAction: "Shop the sale",
  mediaTextHeading: "Studio: alterations and styling",
  mediaTextAction: "Visit the studio",
  categoryGridHeading: "From the paging category",
  productGridHeading: "Picked for you",
  richTextHeading: "Delivery",
  specTableHeading: "Size guide",
  faqHeading: "Questions",
  faqQuestion: "How long does delivery take?",
  faqAnswer: "Two to four working days.",
  videoTitle: "How our linen is made",
  videoAnchor: "linen-film",
  imageCaption: "Linen from the spring edit.",
  promoLabel: "See the simple product up close",
  linksHeading: "On this page",
  linkAnchor: "Delivery times",
  linkCategory: "All the types",
  linkPage: "About the shop",
  noticeText: "Orders ship in two days.",
  noticeAction: "See the paging category",
  columnStart: "Left column text.",
  columnEnd: "Right column text.",
  columnAnchor: "left-column",
} as const;

const a = ACCEPTANCE;

export const ACCEPTANCE_TREE = {
  root: { props: {} },
  content: [
    {
      type: "UspBar",
      props: {
        id: "acc-usp",
        items: [
          { icon: "truck", text: a.usp },
          { icon: "return", text: "30-day returns" },
          { icon: "lock", text: "Secure payment" },
        ],
      },
    },
    {
      type: "Hero",
      props: {
        id: "acc-hero",
        eyebrow: "Collection",
        title: a.heroTitle,
        subtitle: "Dresses, shirts and trousers in linen, cut for warm days.",
        image: IMAGE,
        primary: { label: a.heroPrimary, link: { kind: "category", ...TYPES } },
        secondary: {
          label: a.heroSecondary,
          link: { kind: "product", sku: "E2E-SIMPLE", id: 925, name: "E2E Simple" },
        },
        video: HERO_VIDEO,
        wordsSide: "end",
      },
    },
    {
      type: "CategoryTiles",
      props: { id: "acc-tiles", heading: a.tilesHeading, categories: [TYPES, PAGING] },
    },
    {
      type: "BrandStrip",
      props: { id: "acc-brand-strip", heading: a.brandsHeading },
    },
    {
      type: "ProductCarousel",
      props: {
        id: "acc-carousel",
        heading: a.carouselHeading,
        products: [
          { sku: "E2E-SIMPLE", id: 925, name: "E2E Simple" },
          { sku: "E2E-CONFIG", id: 935, name: "E2E Configurable" },
          { sku: "E2E-NO-SUCH-SKU", id: 999999, name: "A product that was deleted" },
          { sku: "E2E-BUNDLE", id: 937, name: "E2E Bundle" },
        ],
        viewAll: { label: a.carouselViewAll, link: { kind: "url", url: "/e2e/types" } },
        perRow: 5,
      },
    },
    {
      type: "Banner",
      props: {
        id: "acc-banner",
        heading: a.bannerHeading,
        text: "Up to 40% off selected styles, while stock lasts.",
        action: { label: a.bannerAction, link: { kind: "url", url: "/e2e/paging" } },
        tone: "signal",
      },
    },
    {
      type: "MediaText",
      props: {
        id: "acc-media-text",
        image: IMAGE,
        imagePosition: "end",
        heading: a.mediaTextHeading,
        text: "Have a hem taken up, or book an hour with a stylist.\n\nBoth are booked like any product.",
        action: {
          label: a.mediaTextAction,
          link: { kind: "cms", id: 10, identifier: "e2e-cms", title: "E2E CMS page" },
        },
      },
    },
    {
      type: "ProductGrid",
      props: {
        id: "acc-grid-category",
        heading: a.categoryGridHeading,
        source: "category",
        products: [],
        category: [PAGING],
        sort: "price-desc",
        count: 4,
        perRow: 3,
      },
    },
    {
      type: "ProductGrid",
      props: {
        id: "acc-grid-products",
        heading: a.productGridHeading,
        source: "products",
        products: [
          { sku: "E2E-VIRTUAL", id: 927, name: "E2E Virtual" },
          { sku: "E2E-DOWNLOAD", id: 928, name: "E2E Downloadable" },
        ],
        category: [],
        sort: "position",
        count: 8,
      },
    },
    {
      type: "RichText",
      props: {
        id: "acc-rich-text",
        body: `<h2>${a.richTextHeading}</h2><p>We deliver in <strong>two to four</strong> working days.</p><script>window.richTextScript = true</script>`,
      },
    },
    {
      type: "SpecTable",
      props: {
        id: "acc-spec-table",
        heading: a.specTableHeading,
        caption: "Measurements in centimetres.",
        columns: [{ label: "Size" }, { label: "Bust" }, { label: "Waist" }],
        rows: [
          { cells: [{ value: "XS" }, { value: "80" }, { value: "62" }] },
          { cells: [{ value: "S" }, { value: "84" }, { value: "66" }] },
        ],
      },
    },
    {
      type: "Faq",
      props: {
        id: "acc-faq",
        heading: a.faqHeading,
        items: [
          { question: a.faqQuestion, answer: a.faqAnswer },
          { question: "Can I change my order?", answer: "Yes, until it ships." },
        ],
      },
    },
    {
      type: "Video",
      props: {
        id: "acc-video",
        title: a.videoTitle,
        provider: "youtube",
        videoId: "aqz-KE-bpKQ",
        poster: IMAGE,
        anchor: a.videoAnchor,
      },
    },
    {
      type: "Image",
      props: {
        id: "acc-image",
        image: IMAGE,
        caption: a.imageCaption,
        link: { kind: "category", ...TYPES },
      },
    },
    {
      type: "Promo",
      props: {
        id: "acc-promo",
        image: IMAGE,
        label: a.promoLabel,
        link: { kind: "product", sku: "E2E-SIMPLE", id: 925, name: "E2E Simple" },
        category: [],
      },
    },
    {
      type: "LinkList",
      props: {
        id: "acc-link-list",
        heading: a.linksHeading,
        links: [
          // RichText's heading, by the anchor the sanitiser gives it.
          { label: a.linkAnchor, link: { kind: "url", url: "#delivery" } },
          { label: a.linkCategory, link: { kind: "category", ...TYPES } },
          {
            label: a.linkPage,
            link: { kind: "cms", id: 10, identifier: "e2e-cms", title: "E2E CMS page" },
          },
        ],
        category: [],
      },
    },
    {
      type: "Notice",
      props: {
        id: "acc-notice",
        text: a.noticeText,
        action: { label: a.noticeAction, link: { kind: "url", url: "/e2e/paging" } },
      },
    },
    {
      type: "Columns",
      props: {
        id: "acc-columns",
        layout: "halves",
        gap: "l",
        align: "center",
        first: [
          {
            type: "RichText",
            props: {
              id: "acc-column-start",
              body: `<p>${a.columnStart}</p>`,
              anchor: a.columnAnchor,
            },
          },
        ],
        second: [
          { type: "RichText", props: { id: "acc-column-end", body: `<p>${a.columnEnd}</p>` } },
        ],
        third: [],
      },
    },
  ],
};
