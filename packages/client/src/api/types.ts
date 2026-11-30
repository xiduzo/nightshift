import type { AppRouterClient } from "@nightshift/api/client";
import type { InferClientInputs, InferClientOutputs } from "@orpc/client";
import type { RouterUtils } from "@orpc/tanstack-query";

export type ApiClient = AppRouterClient;

export type ApiQueryUtils = RouterUtils<ApiClient>;

export type ApiOutputs = InferClientOutputs<ApiClient>;

export type ApiInputs = InferClientInputs<ApiClient>;
