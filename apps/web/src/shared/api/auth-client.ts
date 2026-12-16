import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

import { SERVER_URL } from "./server-url";

export const authClient = createAuthClient({
	baseURL: SERVER_URL,
	plugins: [twoFactorClient(), oauthProviderClient()],
});
