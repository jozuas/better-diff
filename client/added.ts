// Adds the item to the items, until the returned function is called.
export function added<Item>(items: Set<Item>, item: Item): () => void {
  items.add(item);

  return () => {
    items.delete(item);
  };
}
