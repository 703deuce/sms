/**
 * P2-03 surface contract: every finished or blocked Needs-you item says "Here's what I did" and, only while something
 * is still open, "Here's what I need". Plain sentences built from structured fields, never from parsing free text.
 */

export type SurfaceContract = { did: string; need: string | null }

function clean(text: string | null | undefined): string {
  return (text ?? '').trim()
}

function sentence(text: string): string {
  const t = clean(text)
  if (!t) return ''
  const last = t[t.length - 1]
  return last === '.' || last === '!' || last === '?' ? t : `${t}.`
}

/** A finished job: what it did, and nothing needed. */
export function finishedContract(title: string | null | undefined, progress: string | null | undefined): SurfaceContract {
  const name = clean(title) || 'your request'
  const detail = clean(progress)
  return { did: detail ? sentence(detail) : sentence(`Finished ${name}`), need: null }
}

/** A job that could not finish: what happened, and what would let it continue. */
export function blockedContract(title: string | null | undefined, body: string | null | undefined, connection = false): SurfaceContract {
  const name = clean(title) || 'this task'
  const detail = clean(body)
  return {
    did: detail ? sentence(`Tried to finish ${name}. ${sentence(detail)}`) : sentence(`Tried to finish ${name}, but it stopped before it was done`),
    need: connection
      ? 'Reconnect the app it needs, then open the chat and ask it to continue.'
      : 'Open the chat and tell it how you want to continue.',
  }
}

/** A question only the customer can answer. */
export function questionContract(title: string | null | undefined, question: string | null | undefined): SurfaceContract {
  const name = clean(title)
  return {
    did: name ? sentence(`Paused on ${name} until you decide`) : 'Paused until you decide.',
    need: sentence(clean(question) || 'Answer the question so it can continue.'),
  }
}

/** An approval (including money) the customer's own rules say to ask about. */
export function approvalContract(title: string | null | undefined, consequence: string | null | undefined): SurfaceContract {
  const name = clean(title) || 'an action that needs your OK'
  const detail = clean(consequence)
  return {
    did: detail ? sentence(`Prepared ${name}. ${sentence(detail)}`) : sentence(`Prepared ${name} and stopped before doing it`),
    need: 'Your OK before it goes ahead.',
  }
}

/** A permission change proposed from chat. */
export function changeContract(summary: string | null | undefined): SurfaceContract {
  return {
    did: sentence(clean(summary) || 'Proposed a permission change'),
    need: 'Confirm the change, or keep things as they are.',
  }
}
