import { createSchema } from "graphql-yoga";
import type { GraphQLContext } from "./context";
import { typeDefs } from "./typeDefs";
import { JSONScalar, DateTimeScalar } from "./scalars";
import { buildReadResolvers, COLLECTION_CONFIGS } from "./collections";
import { entityMutationResolvers, entityTypeResolvers } from "./resolvers/entities";
import { applicationMutationResolvers, applicationQueryResolvers, applicationTypeResolvers } from "./resolvers/applications";
import { interviewMutationResolvers, interviewQueryResolvers } from "./resolvers/interviews";
import { taskMutationResolvers, taskQueryResolvers } from "./resolvers/tasks";
import { dashboardQueryResolvers } from "./resolvers/dashboard";
import { miscMutationResolvers, miscQueryResolvers } from "./resolvers/misc";
import {
  extensionMutationResolvers,
  extensionQueryResolvers,
} from "./resolvers/extension";
import {
  relayMutationResolvers,
  relayQueryResolvers,
  relaySubscriptionResolvers,
} from "./resolvers/relay";
import {
  availabilityMutationResolvers,
  availabilityQueryResolvers,
} from "./resolvers/availability";
import { zadarmaMutationResolvers, zadarmaQueryResolvers } from "./resolvers/zadarma";
import { slackMutationResolvers, slackQueryResolvers } from "./resolvers/slack";

const profiles = buildReadResolvers(COLLECTION_CONFIGS.profiles);
const templates = buildReadResolvers(COLLECTION_CONFIGS.templates);
const prompts = buildReadResolvers(COLLECTION_CONFIGS.prompts);
const interviewees = buildReadResolvers(COLLECTION_CONFIGS.interviewees);
const users = buildReadResolvers(COLLECTION_CONFIGS.users);

export const schema = createSchema<GraphQLContext>({
  typeDefs,
  resolvers: {
    JSON: JSONScalar,
    DateTime: DateTimeScalar,
    ...entityTypeResolvers,
    ...applicationTypeResolvers,
    Query: {
      ...miscQueryResolvers,
      profiles: profiles.list,
      profile: profiles.byId,
      templates: templates.list,
      template: templates.byId,
      prompts: prompts.list,
      prompt: prompts.byId,
      interviewees: interviewees.list,
      interviewee: interviewees.byId,
      users: users.list,
      user: users.byId,
      ...applicationQueryResolvers,
      ...interviewQueryResolvers,
      ...taskQueryResolvers,
      ...dashboardQueryResolvers,
      ...extensionQueryResolvers,
      ...relayQueryResolvers,
      ...availabilityQueryResolvers,
      ...zadarmaQueryResolvers,
      ...slackQueryResolvers,
    },
    Mutation: {
      ...entityMutationResolvers,
      ...applicationMutationResolvers,
      ...interviewMutationResolvers,
      ...taskMutationResolvers,
      ...miscMutationResolvers,
      ...extensionMutationResolvers,
      ...relayMutationResolvers,
      ...availabilityMutationResolvers,
      ...zadarmaMutationResolvers,
      ...slackMutationResolvers,
    },
    Subscription: {
      ...relaySubscriptionResolvers,
    },
  },
});
