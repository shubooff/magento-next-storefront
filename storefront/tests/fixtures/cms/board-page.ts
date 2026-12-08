import type { PublishedCmsPage } from "@/lib/cms/types";

// The CmsPage boards' "Customer service" page (DS-11, design/manifest.ts): a page built from blocks,
// the LinkList (the "On this page" box, D-108), RichText, SpecTable and Faq of the boards, with their words as the boards write them (their
// brackets are the canvas's placeholders for the shop's own text). The test page
// `tests/e2e/pages/cms-page-board.test` renders it as the CMS route does.

const SIZES = [
  ["XS", "[80]", "[62]", "[86]"],
  ["S", "[84]", "[66]", "[90]"],
  ["M", "[88]", "[70]", "[94]"],
  ["L", "[94]", "[76]", "[100]"],
  ["XL", "[100]", "[82]", "[106]"],
];

const QUESTIONS = [
  "How long does delivery take?",
  "Can I change my order after placing it?",
  "How do I pay by bank transfer?",
  "Do you deliver outside the United States?",
];

export const BOARD_TREE = {
  root: { props: {} },
  content: [
    {
      type: "LinkList",
      props: {
        id: "board-on-this-page",
        heading: "On this page",
        links: [
          ["Delivery", "#delivery"],
          ["Returns", "#returns"],
          ["Size guide", "#size-guide-womens-clothing"],
          ["Questions", "#questions"],
          ["Contact", "/contact"],
        ].map(([label, url]) => ({ label, link: { kind: "url", url } })),
        category: [],
      },
    },
    {
      type: "RichText",
      props: {
        id: "board-delivery",
        body:
          "<h2>Delivery</h2><p>[Delivery text from the shop: carriers, times, the free-shipping threshold.]</p>" +
          "<h2>Returns</h2><p>[Returns text from the shop. Returns are not handled online in Magento Open Source.]</p>",
      },
    },
    {
      type: "SpecTable",
      props: {
        id: "board-sizes",
        heading: "Size guide: women's clothing",
        caption: "[Measurements are placeholders; the shop supplies them.]",
        columns: ["Size", "Bust (cm)", "Waist (cm)", "Hip (cm)"].map((label) => ({ label })),
        rows: SIZES.map((row) => ({ cells: row.map((value) => ({ value })) })),
      },
    },
    {
      type: "Faq",
      props: {
        id: "board-questions",
        heading: "Questions",
        items: QUESTIONS.map((question) => ({ question, answer: "[Answer from the shop.]" })),
      },
    },
  ],
};

export const BOARD_PAGE: PublishedCmsPage = {
  id: null,
  identifier: "customer-service",
  title: "Customer service",
  metaTitle: null,
  heading: "Customer service",
  description: "Delivery, returns, sizing and how to reach us.",
  content: { json: JSON.stringify(BOARD_TREE), schemaVersion: 1 },
};
