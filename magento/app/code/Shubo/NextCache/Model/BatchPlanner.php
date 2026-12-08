<?php
declare(strict_types=1);

namespace Shubo\NextCache\Model;

/**
 * Turns one target's queued Magento tags into the next request (spec 08, section 4.3, steps 2 and 3):
 * enrich, collapse, cap. Pure; the worker supplies the lookups.
 */
final class BatchPlanner
{
    /**
     * @param array<int, array{tag: string, immediate: bool, queued_ms: int}> $rows the target's set
     * @param array<int, string> $skuByProductId SKUs of the cat_p_<id> tags in $rows that still exist
     * @param array<int, string> $storeCodes store ID => code, every store but admin
     * @return Batch|null null when nothing can be sent now (empty set, or a full flush still inside its interval)
     */
    public function plan(
        array $rows,
        array $skuByProductId,
        array $storeCodes,
        int $collapseAfter,
        int $maxTags,
        bool $flushAllAllowed
    ): ?Batch {
        if ($rows === []) {
            return null;
        }
        usort($rows, static fn (array $a, array $b): int => [$a['queued_ms'], $a['tag']] <=> [$b['queued_ms'], $b['tag']]);
        $oldest = $rows[0]['queued_ms'];

        foreach ($rows as $row) {
            if ($row['tag'] === TagRules::FLUSH_ALL) {
                // A full flush replaces every other tag, so nothing else is sent until it can go.
                return $flushAllAllowed
                    ? new Batch(Batch::MODE_ALL, [], [], [], [TagRules::FLUSH_ALL], $rows, $oldest)
                    : null;
            }
        }

        // Each row becomes a unit: its outgoing tags, sent together or not at all.
        $units = [];
        $familyCount = [];
        $familyHasBare = [];
        foreach ($rows as $row) {
            $tag = $row['tag'];
            $outgoing = $this->enrich($tag, $skuByProductId, $storeCodes);
            $family = TagRules::family($tag);
            if ($family !== null) {
                if (TagRules::isBare($tag)) {
                    $familyHasBare[$family] = true;
                } else {
                    $familyCount[$family] = ($familyCount[$family] ?? 0) + count($outgoing);
                }
            }
            $units[] = ['row' => $row, 'family' => $family, 'tags' => $outgoing];
        }

        $collapsedFamilies = [];
        foreach (array_keys($familyCount + $familyHasBare) as $family) {
            if (isset($familyHasBare[$family]) || $familyCount[$family] > $collapseAfter) {
                $collapsedFamilies[$family] = $familyCount[$family] ?? 0;
            }
        }

        $tags = [];
        $immediate = [];
        $collapsed = [];
        $purge = [];
        $sentRows = [];

        // Collapsed families first: one tag each, covering everything queued in them.
        foreach ($collapsedFamilies as $family => $replaced) {
            if (count($tags) >= $maxTags) {
                break;
            }
            $tags[$family] = true;
            $purge[$family] = true;
            if ($replaced > 0) {
                $collapsed[$family] = $replaced;
            }
            foreach ($units as $unit) {
                if ($unit['family'] === $family) {
                    $sentRows[] = $unit['row'];
                }
            }
        }

        foreach ($units as $unit) {
            if ($unit['family'] !== null && isset($collapsedFamilies[$unit['family']])) {
                continue;
            }
            $new = array_values(array_filter($unit['tags'], static fn (string $t): bool => !isset($tags[$t])));
            // A row whose own tags exceed the cap (config:<store> for many stores) goes alone, or it would never go.
            if ($tags !== [] && count($tags) + count($new) > $maxTags) {
                continue;
            }
            foreach ($new as $tag) {
                $tags[$tag] = true;
            }
            $row = $unit['row'];
            // Catalogue and bare tags are never immediate, whatever the row says (spec 08, section 4.1).
            if ($row['immediate'] && TagRules::isImmediate($row['tag'])) {
                foreach ($unit['tags'] as $tag) {
                    if (!TagRules::isBare($tag) && !str_starts_with($tag, 'sku:')) {
                        $immediate[$tag] = true;
                    }
                }
            }
            if (!str_starts_with($row['tag'], 'nav:')) {
                $purge[$row['tag']] = true;
            }
            $sentRows[] = $row;
        }

        if ($sentRows === []) {
            return null;
        }
        return new Batch(
            Batch::MODE_TAGS,
            array_keys($tags),
            array_keys($immediate),
            $collapsed,
            array_map('strval', array_keys($purge)),
            array_map(static fn (array $r): array => ['tag' => $r['tag'], 'queued_ms' => $r['queued_ms']], $sentRows),
            min(array_map(static fn (array $r): int => $r['queued_ms'], $sentRows))
        );
    }

    /**
     * The tags the storefront receives for one Magento tag (spec 08, section 4.3, step 2).
     *
     * @return string[]
     */
    public function enrich(string $tag, array $skuByProductId, array $storeCodes): array
    {
        if (TagRules::isConfig($tag)) {
            $storeId = TagRules::configStoreId($tag);
            $codes = $storeId === null
                ? array_values($storeCodes)
                : (isset($storeCodes[$storeId]) ? [$storeCodes[$storeId]] : []);
            $out = array_map(static fn (string $code): string => 'config:' . $code, $codes);
        } elseif (($productId = TagRules::productId($tag)) !== null) {
            $out = [$tag];
            if (isset($skuByProductId[$productId])) {
                $out[] = 'sku:' . TagRules::normalise($skuByProductId[$productId]);
            }
        } elseif (str_starts_with($tag, 'cms_b_')) {
            $out = ['cms_b_' . TagRules::normalise(substr($tag, 6))];
        } elseif ($tag === 'cat_c_p') {
            $out = ['cat_c'];
        } else {
            $out = [$tag];
        }
        return array_values(array_unique(array_filter($out, [TagRules::class, 'isSendable'])));
    }
}
