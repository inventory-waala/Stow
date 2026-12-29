"use client"

import { useEffect, useEffectEvent, useState } from "react"

/** The viewport the sheet covers whole — Tailwind's `sm` breakpoint. */
const PHONE = "(max-width: 639.98px)"

/** Marks a history entry as one of ours, and says whose. */
const SHEET = "stowSheet"

/** Tells each open sheet its own entry apart from another sheet's. */
let nextId = 0

type SheetState = { [SHEET]?: number } | null

/** Whether the entry this sheet pushed is the one the browser is sitting on. */
function isOurEntry(id: number) {
  return (window.history.state as SheetState)?.[SHEET] === id
}

/**
 * Makes the phone's Back gesture close an open sheet instead of leaving the
 * page under it.
 *
 * Below `sm` a form sheet covers the screen, so it reads as a screen of its
 * own, and both Android's Back button and the iOS back-swipe are expected to
 * dismiss it. Nothing in the session history says so, though: the sheet is
 * just a layer over the route. Back therefore pops the route, and someone who
 * meant to drop a half-filled form lands on whatever page they were on before
 * this one — the form gone, and the page they were working on gone with it.
 *
 * So opening the sheet pushes a history entry of its own, at the same URL.
 * Back pops that entry, which closes the sheet and leaves the route where it
 * was. Closing the sheet any other way — the X, Escape, a save that
 * succeeds — takes the entry back off, so Back still means "leave this page"
 * the moment the sheet is gone, however many times it has been opened.
 *
 * Phone widths only, because that is where the sheet is a whole screen: on a
 * desktop Back means navigate, and the dialog has a visible X and Escape.
 *
 * @param open  Whether the sheet is open.
 * @param close Closes it. Need not be stable; the latest one is always used.
 */
export function useCloseOnBack(open: boolean, close: () => void) {
  // Per sheet, not per effect run: in development React mounts an effect,
  // tears it down and mounts it again, and both runs have to agree on which
  // entry is theirs or the second run reads the first's entry as a Back press.
  const [id] = useState(() => nextId++)

  // Keeps `close` out of the dependencies below: a caller that passes a fresh
  // function each render would otherwise tear the entry down and push it again
  // on every keystroke in the form.
  const onClose = useEffectEvent(close)

  useEffect(() => {
    if (!open) return
    if (!window.matchMedia(PHONE).matches) return

    // No URL argument, so the route does not change and Next keeps its own
    // router state for this entry (it copies its internals into ours).
    window.history.pushState({ ...window.history.state, [SHEET]: id }, "")

    const onPopState = () => {
      // Still sitting on our entry, so what was popped belongs to a sheet
      // above this one — it closes itself, and this one stays open.
      if (isOurEntry(id)) return
      onClose()
    }
    window.addEventListener("popstate", onPopState)

    return () => {
      window.removeEventListener("popstate", onPopState)
      // Only when our entry is still the current one. If it is not, either
      // Back already popped it (this cleanup *is* the close) or the route
      // moved on underneath us, and going back would undo that navigation.
      if (isOurEntry(id)) window.history.back()
    }
  }, [open, id])
}
