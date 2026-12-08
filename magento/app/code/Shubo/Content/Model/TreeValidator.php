<?php
declare(strict_types=1);

namespace Shubo\Content\Model;

use Shubo\Content\Exception\InvalidDocumentException;

/**
 * Checks a stored block tree on every write (spec 04, sections 3.3 and 4.3): JSON, Puck's shape
 * `{ root: { props }, content: [ { type, props: { id, … } } ] }` (plus Puck's optional `zones`), a string `type`
 * on every block, a `props.id` unique across the whole tree, and at most 2 MiB. Blocks are found wherever Puck
 * may put a slot: in `content`, in zones, and anywhere inside a block's props or `root.props`, array fields
 * included. What each block's props mean is the storefront's business (its Zod schemas run before it calls
 * publish).
 */
class TreeValidator
{
    public const MAX_BYTES = 2 * 1024 * 1024;

    /** The tree of a document that has none yet. */
    public const EMPTY_TREE = '{"root":{"props":{}},"content":[]}';

    private const TOP_LEVEL_KEYS = ['root', 'content', 'zones'];

    /**
     * @throws InvalidDocumentException
     */
    public function validate(string $json): void
    {
        if (strlen($json) > self::MAX_BYTES) {
            throw new InvalidDocumentException(__('The document is larger than %1 bytes.', self::MAX_BYTES));
        }
        try {
            // Objects stay objects, so `{}` and `[]` can be told apart.
            $tree = json_decode($json, false, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException $e) {
            throw new InvalidDocumentException(__('The document is not valid JSON: %1', $e->getMessage()));
        }
        if (!$tree instanceof \stdClass) {
            throw new InvalidDocumentException(__('The document must be an object with "root" and "content".'));
        }
        $unknown = array_diff(array_keys(get_object_vars($tree)), self::TOP_LEVEL_KEYS);
        if ($unknown !== []) {
            throw new InvalidDocumentException(__('Unknown key "%1" in the document.', reset($unknown)));
        }
        if (!isset($tree->root) || !$tree->root instanceof \stdClass) {
            throw new InvalidDocumentException(__('The document needs a "root" object.'));
        }
        if (isset($tree->root->props) && !$tree->root->props instanceof \stdClass) {
            throw new InvalidDocumentException(__('"root.props" must be an object.'));
        }
        if (!isset($tree->content) || !is_array($tree->content)) {
            throw new InvalidDocumentException(__('The document needs a "content" list.'));
        }
        $ids = [];
        $this->blocks($tree->content, 'content', $ids);
        if (isset($tree->zones)) {
            if (!$tree->zones instanceof \stdClass) {
                throw new InvalidDocumentException(__('"zones" must be an object.'));
            }
            foreach (get_object_vars($tree->zones) as $zone => $items) {
                if (!is_array($items)) {
                    throw new InvalidDocumentException(__('Zone "%1" must be a list.', $zone));
                }
                $this->blocks($items, 'zones.' . $zone, $ids);
            }
        }
        if (isset($tree->root->props)) {
            $this->scan($tree->root->props, 'root.props', $ids);
        }
    }

    /**
     * A list that holds blocks only (`content`, a zone).
     *
     * @param array<mixed> $items
     * @param array<string, true> $ids
     */
    private function blocks(array $items, string $path, array &$ids): void
    {
        foreach ($items as $index => $item) {
            $at = $path . '[' . $index . ']';
            if (!$this->looksLikeBlock($item)) {
                throw new InvalidDocumentException(__('%1 must be a block with "type" and "props".', $at));
            }
            $this->block($item, $at, $ids);
        }
    }

    /**
     * @param array<string, true> $ids
     */
    private function block(\stdClass $item, string $at, array &$ids): void
    {
        if (!is_string($item->type) || $item->type === '') {
            throw new InvalidDocumentException(__('%1 needs a "type" string.', $at));
        }
        $id = $item->props->id ?? null;
        if (!is_string($id) || $id === '') {
            throw new InvalidDocumentException(__('%1 needs a "props.id" string.', $at));
        }
        if (isset($ids[$id])) {
            throw new InvalidDocumentException(__('Block id "%1" is used more than once.', $id));
        }
        $ids[$id] = true;
        $this->scan($item->props, $at . '.props', $ids);
    }

    /**
     * Finds blocks anywhere inside a prop value: Puck puts slots directly in props, inside array fields
     * (`props.columns[0].content`) and in `root.props`. A block-shaped item is checked as a block; any other list
     * or object (FAQ entries, product references) is searched further.
     *
     * @param array<string, true> $ids
     */
    private function scan(mixed $value, string $path, array &$ids): void
    {
        if (is_array($value)) {
            foreach ($value as $index => $item) {
                $at = $path . '[' . $index . ']';
                if ($this->looksLikeBlock($item)) {
                    $this->block($item, $at, $ids);
                } else {
                    $this->scan($item, $at, $ids);
                }
            }
        } elseif ($value instanceof \stdClass) {
            foreach (get_object_vars($value) as $name => $item) {
                $this->scan($item, $path . '.' . $name, $ids);
            }
        }
    }

    private function looksLikeBlock(mixed $item): bool
    {
        return $item instanceof \stdClass && property_exists($item, 'type') && isset($item->props)
            && $item->props instanceof \stdClass;
    }
}
