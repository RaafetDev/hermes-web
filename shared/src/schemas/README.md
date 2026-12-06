# Vendored gateway contract

This is the exact OpenRPC contract copied from:

- Repository: `Hy4ri/hermes-mobile`
- Pinned source commit: `d6ebc909c5fd7f76fe6224970bf4ac0415594e36`
- Upstream path: `app/src/test/resources/gateway-contract/openrpc.json`
- OpenRPC version: `1.3.2`

It currently defines 265 JSON-RPC methods and 926 component schemas. The mobile client's 102 method constants are separately mirrored in `../gateway/methods.ts`.

Do not hand-edit this file. Update it only when the pinned upstream contract changes, then review method/schema diffs and add or update web-side typed descriptors and contract tests. The source sync configuration is `../../../scripts/upstream-config.json`.
