// The client half of a person's own list of agents (0.7.10): read it, and end one.
export interface ConnectedAgent { id: string; name: string; host: string; resource: string; since: string; lastUsed: string; ends: string }

async function answer<T>(res: Response): Promise<T> {
  const read = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) throw new Error(typeof read.error === 'string' ? read.error : `HTTP ${res.status}`)
  return read as T
}
/** `GET /api/session/agents`. */
export const connectedAgents = async (): Promise<ConnectedAgent[]> => (await answer<{ agents: ConnectedAgent[] }>(await fetch('/api/session/agents'))).agents
/** `DELETE /api/session/agents/:id`. */
export async function endAgent(id: string): Promise<void> {
  const res = await fetch(`/api/session/agents/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (!res.ok) await answer(res)
}
