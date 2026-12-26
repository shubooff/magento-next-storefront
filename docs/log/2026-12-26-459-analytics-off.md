### 2026-12-26 — #459 Magento Analytics off

Magento's Advanced Reporting is off in every shop, at the owner's word (D-249): ten modules are 0 in `app/etc/config.php`, and `cli/setup` removes what they left in a shop installed before (`cli/lib/analytics-remove.php`).

**How it was verified:** see below; not yet run against Magento.
