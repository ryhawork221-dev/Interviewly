import type { GraphQLResolveInfo } from "graphql";

/**
 * Maps a GraphQL field name to one or more Mongo paths to include in a
 * projection. `null` means the field is computed in JS and needs no extra path.
 */
export type ProjectionMap = Record<string, string | string[] | null>;

/** Top-level field names selected on the entity returned by this resolver. */
export function selectedFields(info: GraphQLResolveInfo): Set<string> {
  const out = new Set<string>();
  for (const node of info.fieldNodes) {
    const selectionSet = node.selectionSet;
    if (!selectionSet) continue;
    for (const selection of selectionSet.selections) {
      if (selection.kind === "Field") out.add(selection.name.value);
    }
  }
  return out;
}

/**
 * Builds a Mongo inclusion projection from the GraphQL selection set so we only
 * fetch the fields the client actually asked for (compact payloads). `_id` is
 * always included.
 */
export function projectionFromInfo(
  info: GraphQLResolveInfo,
  map: ProjectionMap
): Record<string, 1> {
  const projection: Record<string, 1> = { _id: 1 };
  for (const field of selectedFields(info)) {
    const mapped = field in map ? map[field] : field;
    if (mapped === null) continue;
    if (Array.isArray(mapped)) {
      for (const path of mapped) projection[path] = 1;
    } else {
      projection[mapped] = 1;
    }
  }
  return projection;
}
