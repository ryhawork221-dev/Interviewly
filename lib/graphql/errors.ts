import { GraphQLError } from "graphql";

export function unauthorized(message = "Unauthorized"): GraphQLError {
  return new GraphQLError(message, { extensions: { code: "UNAUTHORIZED" } });
}

export function forbidden(message = "Forbidden"): GraphQLError {
  return new GraphQLError(message, { extensions: { code: "FORBIDDEN" } });
}

export function badRequest(message = "Bad request"): GraphQLError {
  return new GraphQLError(message, { extensions: { code: "BAD_USER_INPUT" } });
}

export function notFound(message = "Not found"): GraphQLError {
  return new GraphQLError(message, { extensions: { code: "NOT_FOUND" } });
}
