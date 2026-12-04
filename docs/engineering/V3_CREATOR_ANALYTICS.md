# V3 creator analytics — bounded date projection

GET /api/onlineteacherv3/creator-metrics remains unchanged without date parameters.
With from, to and grain (day/week/month), all mandatory together, it calls the
existing RPC overload. Dates are UTC, from inclusive and to exclusive, at most
366 days. Prior period is the immediately preceding equal number of calendar
days. Week buckets begin Monday; month buckets begin on the first. First/last
buckets may be partial. No new event collection or worker.

| Metric | Authority and interpretation |
| --- | --- |
| publication_views | Existing signed-in view records for currently published creator-tagged VibePress items; not impressions or unique viewers |
| retained_publication_saves | Current publication-save records created in period; deletions are not reconstructed |
| retained_new_followers | Current follow relationships created in period; not net follower growth |
| retained_mini_likes / retained_mini_saves | Current canonical interaction rows for approved published Minis, dated by creation |
| publications_published / minis_published | Currently eligible content with publication date in period; not historical deleted content |
| snapshot | Current counts; independent of date selection |

Do not label save/view division a conversion rate. Metrics without sufficient
canonical evidence are explicitly listed as unavailable, never filled with
zero. Reading session, podcast, resource, audience and classroom integrations
require separate verified source/consent contracts. No identities, private
messages or individual activity are returned. Existing discovery consent and
feature flags are unchanged. No analytics data is written.

This is a first bounded backend slice; dashboard wiring, broader metric coverage,
full production acceptance and realistic-volume performance remain separate
requirements. Existing no-argument RPC remains backward compatible.

## Content and professional activity extension

`approved_mini_comments` counts currently approved comments by their original
creation date, never pending/hidden comments or commenter identities.
`opportunities_published` counts currently published opportunities whose
publication timestamp falls in the selected period; it is not applications or
appointment attendance. The bounded top-publication list is ordered by recorded
views, then ID; the top-Mini list by retained likes + saves + approved comments,
then ID. Both contain only currently eligible content owned by the caller,
at most ten items per type. Publication views include a prior-period count.
These are separate ranking measures, not a unified popularity or conversion
score. All values are derived from the same existing event projection.
