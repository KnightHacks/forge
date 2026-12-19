---
id: DEC-MCP-INVESTIGATIONS
---

# Let Officers investigate questions a dashboard can’t predict

During the Hackathon, answering unexpected questions meant connecting to the worker and querying Forge directly. Organizers needed answers while the event was still running.

Officers also diagnose sign-in failures. Inspecting session records has helped past Officers resolve incidents that dashboards could not explain. The [Officer query scope](../../openspec/specs/mcp/spec.md) intentionally includes authentication records, including raw session and token values.

Read-only access protects the database from changes through the query tool. The connected client can still receive sensitive values. Keep credentials and query results out of activity logs. Route changes through Blade actions so their permission and audit checks apply.

Global · [DEC-GLOBAL-HISTORY](global-history.md) · [DEC-GLOBAL-JUDGMENT](global-judgment.md)
