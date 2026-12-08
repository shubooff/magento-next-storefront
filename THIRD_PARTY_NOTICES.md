# Third-party notices

The repository's own code and documents are under [LICENSE](LICENSE) (all rights reserved). These parts come from others and keep their own terms:

| What | Where | Licence |
|---|---|---|
| Archivo (font files copied from the build for the design export) | `storefront/design/fonts/` | SIL Open Font License 1.1: [licenses/OFL-Archivo.txt](licenses/OFL-Archivo.txt) |
| JetBrains Mono (font files copied from the build for the design export) | `storefront/design/fonts/` | SIL Open Font License 1.1: [licenses/OFL-JetBrainsMono.txt](licenses/OFL-JetBrainsMono.txt) |
| The design canvas's runtime, which bundles React | `storefront/design/source/runtime/dc-runtime.js` | React: MIT, as the file's header says. The rest is the design tool's runtime, pinned byte for byte as the design test harness needs it (spec 11) |
| Magento's Varnish configuration, adapted | `magento/docker/varnish/default.vcl` | Derived from the VCL that Magento Open Source generates (`bin/magento varnish:vcl:generate`); Magento Open Source is under OSL-3.0, which covers this file |
| Adobe's Magento security patches | `magento/patches/*.patch` | Changes to Magento Open Source, published by Adobe for anyone to apply; Magento Open Source is under OSL-3.0 |
| npm and Composer dependencies | `storefront/package.json`, `magento/composer.json` | Each under its own licence; none is vendored in this repository |
