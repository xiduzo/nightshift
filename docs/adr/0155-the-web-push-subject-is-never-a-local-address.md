# 155. The Web Push subject is never a local address

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Each Web Push message has a VAPID subject. A push service may contact the sender
there. Apple's push service refuses a message whose subject is a local address. Most
daemons run on a computer at home and have no public address.

## Decision

The subject is the first of these that is an `https:` address and not local:

1. the public address of the daemon (`BETTER_AUTH_URL`, on a Host)
2. the address of the web app (`CORS_ORIGIN`)
3. the page of the project, `https://github.com/xiduzo/nightshift`

Local means `localhost`, a name that ends in `.localhost` or `.local`, or an address
that starts with `127.`, `10.`, `192.168.` or `[::1]`.

## Consequences

- A daemon without a public address still sends Web Push to Safari and to an iPhone.
- A push service that wants to contact such a daemon reaches the page of the project.
- The fallback can go only when every sending daemon has a public address.

## Where

- `packages/daemon/src/runtime/daemon-env.ts`
