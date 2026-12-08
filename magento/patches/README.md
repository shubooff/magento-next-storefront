# Adobe's security patches for Magento Open Source 2.4.9

Adobe publishes 2.4.9's security fixes as **isolated patch files**, not as Composer versions ("Composer packages aren't published alongside them", the monthly KB articles below), so `composer install` never applies them. The files here are Adobe's, byte for byte; `cli/setup` applies them after `composer install`, in the order of `series` (`cli/lib/patches.sh`, D-125). `cli/patches status` shows the patch level and whether `vendor/` has the whole series.

Only the Open Source (`-CE`) files and the hotfix's 2.4.9 file are committed. Each monthly zip also holds `-EE` and `-B2B` files, which patch Adobe Commerce and B2B modules this project does not install.

| File | Bulletin | Patch level after it | Adobe's page | Zip (sha256 of the zip) |
|---|---|---|---|---|
| `249-2026-07-001-CE.patch` | [APSB26-73](https://www.adobe.com/trust/security/products/commerce/apsb26-73.html), 2026-07-14, priority 2 | 2.4.9-2026-jul | [ka-37421](https://experienceleague.adobe.com/en/docs/experience-cloud-kcs/kbarticles/ka-37421) | <https://repo.magento.com/patch/2-4-9-jul-2026.zip> (`650e8e34…48984`) |
| `249-2026-08-001-CE.patch` | [APSB26-92](https://www.adobe.com/trust/security/products/commerce/apsb26-92.html), 2026-08-11, priority 2 | 2.4.9-2026-aug | [ka-40380](https://experienceleague.adobe.com/en/docs/experience-cloud-kcs/kbarticles/ka-40380) | <https://repo.magento.com/patch/2-4-9-aug-2026.zip> (`0f300d04…0b72e1`) |
| `249-2026-09-001-CE.patch` | [APSB26-138](https://www.adobe.com/trust/security/products/commerce/apsb26-138.html), 2026-09-08, priority 2 | 2.4.9-2026-sep | [ka-44020](https://experienceleague.adobe.com/en/docs/experience-cloud-kcs/kbarticles/ka-44020) | <https://repo.magento.com/patch/2-4-9-sep-2026.zip> (`9fe17a96…4cd686`) |
| `249-2026-10-001-CE.patch` | [APSB26-153](https://www.adobe.com/trust/security/products/commerce/apsb26-153.html), 2026-10-13, priority 2 (CVE-2026-103849, CVSS 10.0, no login: a bypass of the September hotfix) | 2.4.9-2026-oct | [ka-49323](https://experienceleague.adobe.com/en/docs/experience-cloud-kcs/kbarticles/ka-49323) | <https://repo.magento.com/patch/2-4-9-oct-2026.zip> (`1d995f55…f1d30`) |
| `VULN-39341_249.patch` | [APSB26-146](https://www.adobe.com/trust/security/products/commerce/apsb26-146.html), 2026-09-07, **priority 1**, CVE-2026-75650 (CVSS 10.0, no login, exploited in the wild): the hotfix VULN-39341, not part of any monthly patch | (a hotfix; no level of its own) | [the APSB26-146 announcement](https://experienceleague.adobe.com/en/docs/commerce-knowledge-base/kb/announcements/commerce-apsb26-146) | <https://repo.magento.com/patch/VULN-39341-composer-patches.zip> (`5f98d409…669e1`) |

Full sha256 of the zips, as downloaded on 2026-11-27:

```
650e8e34e925653a1b3980ce053b9cb993dc2b22e72ee80b5557e03f36848984  2-4-9-jul-2026.zip
0f300d043b5f7f9558d2d1ffe13b91ec84b5766549adbaec1fc73278ff72b0e1  2-4-9-aug-2026.zip
9fe17a9681d94deaaeb2ca9245e1e1bcd9fad9b3478fbcaaa8ab1a94ee4cd686  2-4-9-sep-2026.zip
1d995f5998a65dc46c76c31bb4cff799ebaf26121ca933ec18a708393b2f1d30  2-4-9-oct-2026.zip
5f98d409e627c0ac77fb9cbff4bf139c17ad69550dc06411a4b4d0aeadd669e1  VULN-39341-composer-patches.zip
```

The downloads are public: no Adobe account and no terms to accept. 2.4.9's first bulletin, APSB26-73, lists plain "2.4.9" as affected, so there is nothing between the release (May 2026) and July. Adobe's bulletin list showed no Commerce bulletin between 2026-10-13 and 2026-11-24.

**Order.** The monthly patches build on each other ("apply all earlier monthly Isolated patches first, cumulatively, in release order", ka-49323). The hotfix may go before or after a monthly patch (ka-44020); here it goes last, and all five apply cleanly to 2.4.9 in this order. The July patch adds Adobe's status tool, `vendor/bin/patch-status`, which `cli/setup` and `cli/patches status` print.

**Adding next month's patch:** read the new bulletin and its KB article (Adobe's [bulletin list](https://www.adobe.com/trust/security/bulletins-and-advisories.html), filtered to Commerce); download the 2.4.9 zip into an empty folder outside the repository; copy its `-CE` file here unchanged (and a hotfix's `_249` file); add its line at the end of `series` and its row above; run `cli/setup` (it applies only the new file) and `cli/test`. A patch that changes `nginx.conf.sample` takes effect when `cli/setup` reloads `web`. On staging, the owner's go-ahead first (`magento/README.md`, "Staging server").

**Removing or replacing a patch** (Adobe revises a file, or 2.4.10 replaces the series): edit `series`. The next `cli/setup` sees the record differ, reinstalls from Composer every package that the series or the record names (the record keeps a `touches` line for each package a patch changed, so a package a new series no longer touches is put back too), and applies the series from the start. An empty `series` puts back Composer's code and drops the record. `cli/patches remove` does the same without editing `series` (the rollback in `magento/README.md`).

**Upgrading Magento** (a new `-p` or minor version): Composer's new code already has these fixes, and these files will not apply to it. Empty `series` in the same change (or replace it with the new version's patches); the new `composer.lock` already makes the next `cli/setup` start from Composer's code.
