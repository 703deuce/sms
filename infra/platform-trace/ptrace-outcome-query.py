# Runs INSIDE the clips-worker container (stdin), read-only session. Prints one JSON object.
# Used by transovo-trace-collect outcome_sweep(): business outcomes, not only errors.
import json, os, sys
import psycopg2
since = sys.argv[1]
c = psycopg2.connect(os.environ['DATABASE_URL'], connect_timeout=10)
c.set_session(readonly=True)
cur = c.cursor()
cur.execute("SET statement_timeout = '15s'")
def q(sql, args=()):
    cur.execute(sql, args)
    cols = [d[0] for d in cur.description]
    return [dict(zip(cols, r)) for r in cur.fetchall()]
out = {}
out['ended'] = q('''select id, type, status, left(coalesce(error,''),300) as error, attempts, "projectId" as project_id,
  "clipId" as clip_id, "createdAt" as created_at, "finishedAt" as finished_at from clip_jobs
  where "finishedAt" > %s::timestamptz order by "finishedAt" limit 500''', (since,))
out['stuck'] = q('''select id, type, status, "createdAt" as created_at, attempts from clip_jobs
  where status not in ('DONE','FAILED','CANCELLED','CANCELED','SKIPPED') and "createdAt" < now() - interval '2 hours'
  and "createdAt" > now() - interval '3 days' order by "createdAt" limit 50''')
done_projects = sorted({j['project_id'] for j in out['ended'] if j['status'] == 'DONE'
                        and j['type'] in ('STREAM_RENDER', 'PROCESS_PROJECT')})
out['no_clips'] = []
if done_projects:
    out['no_clips'] = q('''select p.id as project_id, count(c.id) as clips, count(c."previewKey") as with_preview
      from clip_projects p left join clips c on c."projectId" = p.id where p.id = any(%s) group by p.id''', (done_projects,))
thumbs = [j['clip_id'] for j in out['ended'] if j['status'] == 'DONE' and j['type'] == 'CARD_THUMBNAIL' and j['clip_id']]
out['thumb_missing'] = q('select id as clip_id from clips where id = any(%s) and "posterKey" is null', (thumbs,)) if thumbs else []
out['render_no_file'] = q('''select id, "clipId" as clip_id, status::text as status, "updatedAt" as updated_at from clip_renders
  where "updatedAt" > %s::timestamptz and status::text in ('READY','DONE','COMPLETED','SUCCEEDED') and "outputKey" is null limit 100''', (since,))
c.rollback(); c.close()
print(json.dumps(out, default=str))
