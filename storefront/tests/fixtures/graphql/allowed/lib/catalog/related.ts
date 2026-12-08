import "server-only";

import { graphql } from "@/lib/graphql/gql";

// Depth 20 as Magento (webonyx) counts it, the most it allows.
export const RELATEDCHAINATLIMIT = graphql(`
  query RelatedChainAtLimit($search: String!) {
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
`);
