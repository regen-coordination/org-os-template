// The package carries no types. Only server/agents/provider.ts loads it, and only when the feature is on.
declare module 'oidc-provider' {
  export const interactionPolicy: any
  export const errors: any
  const Provider: any
  export default Provider
}
