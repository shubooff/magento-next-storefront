import "server-only";

import { graphql } from "@/lib/graphql/gql";

// Depth 21 as Magento (webonyx) counts it: products 0, items 1, 20 levels of related_products.
// Magento allows 20.
export const RELATEDCHAIN = graphql(`
  query RelatedChain($search: String!) {
    products(search: $search) {
      items {
        related_products {
          related_products {
            related_products {
              related_products {
                related_products {
                  related_products {
                    related_products {
                      related_products {
                        related_products {
                          related_products {
                            related_products {
                              related_products {
                                related_products {
                                  related_products {
                                    related_products {
                                      related_products {
                                        related_products {
                                          related_products {
                                            related_products {
                                              related_products {
                                                sku
                                              }
                                            }
                                          }
                                        }
                                      }
                                    }
                                  }
                                }
                              }
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
`);
