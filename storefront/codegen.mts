import type { CodegenConfig } from "@graphql-codegen/cli";

// GraphQL Codegen (spec 01, section 2). `corepack pnpm codegen` writes lib/graphql/ from the
// documents and the committed schema; `corepack pnpm check:graphql` fails when that output is stale.
// scripts/check-graphql.mjs imports this file, so the two never disagree on the settings.

/** Where documents are written: the folders spec 00 section 3 lets call Magento. */
export const documents = [
  "app/**/*.{ts,tsx}",
  "lib/**/*.{ts,tsx}",
  "components/**/*.{ts,tsx}",
  "blocks/**/*.{ts,tsx}",
  "proxy.ts",
  "!lib/graphql/**",
];

const config: CodegenConfig = {
  schema: "schema.graphql",
  documents,
  ignoreNoDocuments: true,
  generates: {
    "lib/graphql/": {
      preset: "client",
      presetConfig: {
        // operations.ts maps results into domain types, so masking would add nothing.
        fragmentMasking: false,
        // A barrel, which spec 00 section 3 forbids; code imports gql.ts and graphql.ts directly.
        skipIndexFile: true,
      },
      config: {
        documentMode: "string",
        useTypeImports: true,
        enumsAsTypes: true,
        strictScalars: true,
        scalars: {},
      },
    },
  },
};

export default config;
