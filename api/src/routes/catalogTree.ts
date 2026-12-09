type WithId = { _id: unknown; key: string };

interface CategoryLike extends WithId {
  situationId: unknown;
}

interface GroupLike {
  key: string;
  parentKey: string;
  name: string;
  description?: string | null;
  order?: number;
  serviceIds?: string[];
}

interface ServiceLike {
  pvogId: string;
  categoryIds?: unknown[];
}

export type TreeNode<S> =
  | {
      type: "group";
      key: string;
      name: string;
      description?: string | null;
      children: TreeNode<S>[];
    }
  | { type: "service"; service: S };

export function buildCatalogTree<
  SituationType extends WithId,
  CategoryType extends CategoryLike,
  GroupType extends GroupLike,
  ServiceType extends ServiceLike,
>(situations: SituationType[], categories: CategoryType[], groups: GroupType[], services: ServiceType[]) {
  const serviceById = new Map(services.map((s) => [s.pvogId, s]));

  const childGroups = new Map<string, GroupType[]>();
  for (const group of groups) {
    const list = childGroups.get(group.parentKey) ?? [];
    list.push(group);
    childGroups.set(group.parentKey, list);
  }

  const byOrder = (a: GroupType, b: GroupType) =>
    (a.order ?? 0) - (b.order ?? 0) || a.key.localeCompare(b.key);

  const buildGroup = (group: GroupType, seen: Set<string>): TreeNode<ServiceType> => {
    const subGroups = (childGroups.get(group.key) ?? [])
      .sort(byOrder)
      .map((child) => buildGroup(child, seen));

    const groupServices = (group.serviceIds ?? []).flatMap((id) => {
      const service = serviceById.get(id);
      if (!service) return [];
      seen.add(id);
      return [{ type: "service", service } as TreeNode<ServiceType>];
    });

    return {
      type: "group",
      key: group.key,
      name: group.name,
      description: group.description,
      children: [...subGroups, ...groupServices],
    };
  };

  return situations.map((situation) => ({
    ...situation,
    categories: categories
      .filter((c) => String(c.situationId) === String(situation._id))
      .map((category) => {
        const seen = new Set<string>();

        const groupNodes = (childGroups.get(category.key) ?? [])
          .sort(byOrder)
          .map((group) => buildGroup(group, seen));

        const looseServices = services
          .filter(
            (s) =>
              (s.categoryIds ?? []).some(
                (id) => String(id) === String(category._id),
              ) && !seen.has(s.pvogId),
          )
          .map((service) => ({ type: "service", service }) as TreeNode<ServiceType>);

        return { ...category, children: [...groupNodes, ...looseServices] };
      }),
  }));
}
