'use client'

import { useEffect, useState } from 'react'
import { ObjectBoard } from './LiveObjectBoard'
import { decodeBoard } from './LiveBoardProtocol'
import styles from './LiveClassroom.module.css'

type Revision = { expected: string; value: string }
type Props = {
  roomId: string
  promptId: string
  body: string
  status: 'active' | 'paused' | 'ended'
  online: boolean
  busy: boolean
  onSync: (expected: string, value: string) => Promise<boolean>
}

function recover(key: string): Revision | null {
  try {
    const revision = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (revision && decodeBoard(revision.expected) && decodeBoard(revision.value)) return revision
  } catch {}
  return null
}

export function LivePresentedBoard({ roomId, promptId, body, status, online, busy, onSync }: Props) {
  const storageKey = 'vibe-presented-board:' + roomId + ':' + promptId
  const [pending, setPending] = useState<Revision | null>(() => recover(storageKey))
  const [undo, setUndo] = useState<string[]>([])
  const [redo, setRedo] = useState<string[]>([])
  const [failed, setFailed] = useState(false)
  const value = pending?.value ?? body
  const doc = decodeBoard(value)
  const conflict = !!pending && body !== pending.expected && body !== pending.value

  function savePending(revision: Revision | null) {
    setPending(revision)
    try {
      if (revision) sessionStorage.setItem(storageKey, JSON.stringify(revision))
      else sessionStorage.removeItem(storageKey)
    } catch {}
  }

  useEffect(() => {
    if (!pending) return
    if (body === pending.value) {
      setPending(null)
      setFailed(false)
      try { sessionStorage.removeItem(storageKey) } catch {}
      return
    }
    if (conflict || failed || !online || busy || status !== 'active') return
    const timer = window.setTimeout(() => {
      void onSync(pending.expected, pending.value).then(ok => {
        if (!ok) setFailed(true)
      })
    }, 220)
    return () => window.clearTimeout(timer)
  }, [pending, body, conflict, failed, online, busy, status, storageKey, onSync])

  useEffect(() => {
    if (online) setFailed(false)
  }, [online])

  function edit(next: string) {
    if (next === value || conflict) return
    savePending({ expected: pending?.expected ?? body, value: next })
    setFailed(false)
  }

  if (!doc) return null

  return <div className={styles.presentedBoard}>
    <div className={styles.presentedBoardStatus} aria-live="polite">
      {conflict ? 'The shared board changed. Your edits are saved in this tab.'
        : pending ? online ? failed ? 'Board sync failed.' : 'Board changes pending.' : 'Offline. Board changes are saved in this tab.'
        : 'Live whiteboard'}
      {failed && !conflict && <button type="button" disabled={!online || busy} onClick={() => setFailed(false)}>Retry</button>}
      {conflict && <button type="button" onClick={() => {
        savePending(null)
        setUndo([])
        setRedo([])
        setFailed(false)
      }}>Discard local edits</button>}
    </div>
    <ObjectBoard labTools floatingTools allowInstruments allowRoomPhotos roomId={roomId}
      roomStatus={status} value={value} page={doc.page} total={doc.total}
      disabled={busy || conflict || status !== 'active'}
      onChange={next => {
        setUndo(items => [...items.slice(-29), value])
        setRedo([])
        edit(next)
      }}
      canUndo={!!undo.length} canRedo={!!redo.length}
      onUndo={() => {
        if (!undo.length) return
        setRedo(items => [...items.slice(-29), value])
        edit(undo[undo.length - 1])
        setUndo(items => items.slice(0, -1))
      }}
      onRedo={() => {
        if (!redo.length) return
        setUndo(items => [...items.slice(-29), value])
        edit(redo[redo.length - 1])
        setRedo(items => items.slice(0, -1))
      }}/>
  </div>
}
