// @adobe/structured-data-validator ships no types; what tests/support/structured-data.ts uses.
declare module "@adobe/structured-data-validator" {
  export default class Validator {
    constructor(schemaOrgJson?: unknown);
    debug: boolean;
    validate(data: {
      jsonld?: Record<string, Record<string, unknown>[]>;
      microdata?: Record<string, Record<string, unknown>[]>;
      rdfa?: Record<string, Record<string, unknown>[]>;
    }): Promise<
      Array<{
        rootType: string;
        severity: "ERROR" | "WARNING";
        issueMessage: string;
        fieldNames?: string[];
      }>
    >;
  }
}
