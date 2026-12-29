"use client"

import * as React from "react"
import { Dialog as SheetPrimitive } from "@base-ui/react/dialog"
import { XIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { useCloseOnBack } from "@/hooks/use-close-on-back"
import { Button } from "@/components/ui/button"

/**
 * The phone half of every create-or-edit form in the app, the way
 * `shared/mobile` is the phone half of every table.
 *
 * A side drawer is the wrong shape for data entry on a phone. It arrives from
 * the edge like a nav drawer, it scrolls as one piece so the title leaves the
 * screen and the Save button sits at the end of a long scroll, and its only
 * way out is a 28px icon in the far top corner. On a 390px screen that is the
 * whole form fighting the person filling it in.
 *
 * So below `sm` a form is a modal layer instead: it rises from the bottom,
 * covers the page, and is built from three rows that do not move — a title bar
 * with the way out, a scrolling body, and an action bar holding the primary
 * button where a thumb already is. Covering the screen also makes it a screen
 * as far as the phone is concerned, so it takes a history entry and Back
 * dismisses it (see useCloseOnBack). From `sm` up it is the same right-hand
 * drawer (or centre dialog, for the wide vouchers) it has always been, so
 * desktop keeps the layout it was designed for.
 *
 * Usage mirrors `ui/sheet`:
 *
 * ```tsx
 * <FormSheet open={open} onOpenChange={setOpen}>
 *   <FormSheetTrigger render={<Button>New customer</Button>} />
 *   <FormSheetContent width="lg">
 *     <FormSheetHeader title="New customer" />
 *     <form action={action} className="contents">
 *       <FormSheetBody>
 *         <FormSheetDescription>Only a name is required.</FormSheetDescription>
 *         …fields…
 *       </FormSheetBody>
 *       <FormSheetFooter>
 *         <Button type="submit">Add customer</Button>
 *       </FormSheetFooter>
 *     </form>
 *   </FormSheetContent>
 * </FormSheet>
 * ```
 *
 * The `className="contents"` on the form matters: header, body and footer are
 * the popup's three flex rows, and a form wrapping two of them would otherwise
 * become a row of its own and break the sticky layout.
 */

/**
 * Open state is tracked here as well as by the primitive, because on a phone
 * the sheet takes a history entry of its own so that Back closes it rather
 * than leaving the page (see useCloseOnBack). That needs both halves: whether
 * the sheet is open, which callers own, and a way to close it, which the
 * primitive owns via `actionsRef`.
 *
 * Closing through `actionsRef` rather than by calling `onOpenChange` directly
 * means a Back press travels the same path as the X button: the primitive
 * reports it, and a controlled caller updates its own state as usual.
 */
function FormSheet({
  open,
  defaultOpen,
  onOpenChange,
  actionsRef,
  ...props
}: SheetPrimitive.Root.Props) {
  // Mirrors the primitive for uncontrolled callers; `open` wins when given.
  const [uncontrolled, setUncontrolled] = React.useState(defaultOpen ?? false)
  const isOpen = open ?? uncontrolled

  const own = React.useRef<SheetPrimitive.Root.Actions | null>(null)
  // A caller's own ref, if it passed one, so it keeps working — both halves
  // want the same actions, and the primitive only fills one ref.
  const actions = actionsRef ?? own

  useCloseOnBack(isOpen, () => actions.current?.close())

  return (
    <SheetPrimitive.Root
      data-slot="form-sheet"
      open={open}
      defaultOpen={defaultOpen}
      actionsRef={actions}
      onOpenChange={(next, details) => {
        setUncontrolled(next)
        onOpenChange?.(next, details)
      }}
      {...props}
    />
  )
}

function FormSheetTrigger({ ...props }: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="form-sheet-trigger" {...props} />
}

function FormSheetClose({ ...props }: SheetPrimitive.Close.Props) {
  return <SheetPrimitive.Close data-slot="form-sheet-close" {...props} />
}

/** How wide the surface is allowed to get from `sm` up. */
const WIDTH = {
  md: "sm:max-w-md",
  lg: "sm:max-w-lg",
  xl: "sm:max-w-xl",
  "2xl": "sm:max-w-2xl",
  "3xl": "sm:max-w-3xl",
  "5xl": "sm:max-w-5xl",
} as const

export type FormSheetWidth = keyof typeof WIDTH

/**
 * Keeps a phone-sized sheet inside the *visual* viewport rather than the
 * layout one.
 *
 * A `position: fixed` element is laid out against the layout viewport, which
 * the soft keyboard does not shrink on iOS and does not shrink on Android
 * either under the default `interactiveWidget`. The keyboard then covers the
 * bottom of the sheet — which is exactly where the Save button lives, so the
 * form becomes unsubmittable without first dismissing the keyboard. Measuring
 * `visualViewport` and pinning the sheet to it means the action bar always
 * ends up sitting on top of the keyboard instead of under it.
 *
 * With no keyboard up this resolves to the full screen, so it changes nothing.
 * Above `sm` it returns null and the classes take over.
 */
interface ViewportBox {
  /** Where the visible area starts, in layout-viewport pixels. */
  top: number
  /** How tall it is. */
  height: number
  /** How much is cut off the bottom — the keyboard, in practice. */
  bottom: number
}

function useVisualViewportBox(): ViewportBox | null {
  const [box, setBox] = React.useState<ViewportBox | null>(null)

  React.useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const phone = window.matchMedia("(max-width: 639.98px)")

    const sync = () => {
      if (!phone.matches) {
        setBox(null)
        return
      }
      const top = Math.max(0, vv.offsetTop)
      const next: ViewportBox = {
        top,
        height: vv.height,
        bottom: Math.max(0, window.innerHeight - top - vv.height),
      }
      setBox((prev) =>
        prev &&
        prev.top === next.top &&
        prev.height === next.height &&
        prev.bottom === next.bottom
          ? prev
          : next
      )
    }

    sync()
    vv.addEventListener("resize", sync)
    vv.addEventListener("scroll", sync)
    phone.addEventListener("change", sync)
    return () => {
      vv.removeEventListener("resize", sync)
      vv.removeEventListener("scroll", sync)
      phone.removeEventListener("change", sync)
    }
  }, [])

  return box
}

function FormSheetOverlay({ className, ...props }: SheetPrimitive.Backdrop.Props) {
  return (
    <SheetPrimitive.Backdrop
      data-slot="form-sheet-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-black/25 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs sm:bg-black/10",
        className
      )}
      {...props}
    />
  )
}

function FormSheetContent({
  className,
  children,
  width = "lg",
  desktop = "drawer",
  mobile = "full",
  style,
  ...props
}: SheetPrimitive.Popup.Props & {
  width?: FormSheetWidth
  /**
   * `drawer` keeps the right-hand sheet, `dialog` centres it (for the wide
   * vouchers), `bottom` keeps it a bottom sheet at every width.
   */
  desktop?: "drawer" | "dialog" | "bottom"
  /** `full` covers the phone screen; `auto` is a bottom sheet hugging content. */
  mobile?: "full" | "auto"
}) {
  const box = useVisualViewportBox()

  // A full-screen sheet is pinned to the visible area outright. A bottom sheet
  // keeps its content height and is simply lifted clear of the keyboard, with
  // its cap measured against what is left rather than against the screen.
  const fitted = !box
    ? style
    : mobile === "full"
      ? { ...style, top: box.top, bottom: "auto", height: box.height }
      : { ...style, bottom: box.bottom, maxHeight: box.height * 0.88 }

  return (
    <SheetPrimitive.Portal>
      <FormSheetOverlay />
      <SheetPrimitive.Popup
        data-slot="form-sheet-content"
        style={fitted}
        className={cn(
          // Phone: a layer over the page, rising from the bottom. The three
          // rows below are its only children, so they can be made to stay put.
          "fixed z-50 flex w-full flex-col overflow-hidden bg-popover text-sm text-popover-foreground shadow-2xl outline-none",
          "transition duration-250 ease-out data-ending-style:opacity-0 data-ending-style:translate-y-full data-starting-style:opacity-0 data-starting-style:translate-y-full",
          mobile === "full"
            ? "inset-x-0 top-0 bottom-0"
            : "inset-x-0 bottom-0 max-h-[88dvh] rounded-t-2xl",
          // From `sm` up, back to the surface this form was designed for. The
          // translate overrides cancel the phone's rise so the drawer slides
          // in from its own edge again.
          "sm:h-auto sm:shadow-lg",
          desktop !== "bottom" &&
            "sm:data-ending-style:translate-y-0 sm:data-starting-style:translate-y-0",
          desktop === "drawer" &&
            "sm:inset-y-0 sm:right-0 sm:left-auto sm:max-h-none sm:rounded-none sm:border-l sm:border-border/70 sm:data-ending-style:translate-x-[2.5rem] sm:data-starting-style:translate-x-[2.5rem]",
          // `inset-0` + `m-auto` + `h-fit` centres without a transform, so the
          // enter and exit transitions stay free to move it.
          desktop === "dialog" &&
            "sm:inset-0 sm:m-auto sm:h-fit sm:max-h-[85svh] sm:w-[calc(100%-4rem)] sm:rounded-xl sm:border sm:border-border/70 sm:data-ending-style:translate-y-2 sm:data-starting-style:translate-y-2",
          desktop === "bottom" &&
            "sm:inset-x-0 sm:bottom-0 sm:mx-auto sm:max-h-[85svh] sm:rounded-t-2xl sm:border-x sm:border-t sm:border-border/70 sm:data-ending-style:translate-y-full sm:data-starting-style:translate-y-full",
          WIDTH[width],
          className
        )}
        {...props}
      >
        {children}
      </SheetPrimitive.Popup>
    </SheetPrimitive.Portal>
  )
}

/**
 * The title bar. It does not scroll, so you always know what you are filling
 * in and never have to hunt for the way out.
 *
 * The close button leads in the DOM and sits on the left on a phone, where a
 * thumb and the platform's own back affordance both live; `sm:order-last`
 * puts it back in the top-right corner on desktop without a second button.
 */
function FormSheetHeader({
  title,
  subtitle,
  aside,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "title"> & {
  title: React.ReactNode
  /**
   * A second line under the title, for what is being edited rather than what
   * the form does — a SKU, the picked stock line. Pinned with the bar, so it
   * stays readable while the body scrolls. Rendered as the dialog's
   * description, so it is announced with the title.
   */
  subtitle?: React.ReactNode
  /** Extra controls for the bar, e.g. the keyboard hint on a voucher. */
  aside?: React.ReactNode
}) {
  return (
    <div
      data-slot="form-sheet-header"
      className={cn(
        "flex shrink-0 items-center gap-2 border-b border-border/70 bg-popover px-2 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4 sm:py-3 sm:pt-3",
        className
      )}
      {...props}
    >
      <FormSheetClose
        render={
          <Button
            variant="ghost"
            size="icon"
            className="size-10 shrink-0 rounded-full sm:order-last sm:size-7"
          />
        }
      >
        <XIcon className="size-5 sm:size-4" />
        <span className="sr-only">Close</span>
      </FormSheetClose>

      <div className="min-w-0 flex-1">
        <SheetPrimitive.Title
          data-slot="form-sheet-title"
          className="truncate font-heading text-base font-medium text-foreground"
        >
          {title}
        </SheetPrimitive.Title>
        {subtitle ? (
          <SheetPrimitive.Description
            data-slot="form-sheet-subtitle"
            className="truncate text-xs text-muted-foreground"
          >
            {subtitle}
          </SheetPrimitive.Description>
        ) : null}
      </div>

      {aside ? <div className="flex shrink-0 items-center gap-1">{aside}</div> : null}
      {children}
    </div>
  )
}

/**
 * The one scrolling row. `min-h-0` is what lets it shrink inside the flex
 * column instead of pushing the action bar off the bottom, and
 * `overscroll-contain` keeps a flick at the end of the form from scrolling
 * the page behind it.
 */
function FormSheetBody({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="form-sheet-body"
      className={cn(
        "min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4",
        className
      )}
      {...props}
    />
  )
}

/** The dialog's description. Lives at the top of the body, not in the bar. */
function FormSheetDescription({
  className,
  ...props
}: SheetPrimitive.Description.Props) {
  return (
    <SheetPrimitive.Description
      data-slot="form-sheet-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

/**
 * The action bar: always on screen, never scrolled past.
 *
 * On a phone its buttons go full width and 44px tall — the app's `h-8` default
 * is a comfortable mouse target and a poor finger one — and it carries the
 * home-indicator inset so the primary button is never under it. From `sm` up
 * it is the right-aligned footer row it was.
 *
 * Put the primary button **last**: the bar stacks in DOM order on a phone, so
 * last is bottom-most, which is where the thumb already rests. On desktop the
 * same order reads left-to-right into the bottom-right corner.
 */
function FormSheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="form-sheet-footer"
      className={cn(
        "flex shrink-0 flex-col gap-2 border-t border-border/70 bg-popover px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]",
        "[&>[data-slot=button]]:h-11 [&>[data-slot=button]]:w-full [&>[data-slot=button]]:text-[0.9375rem]",
        "sm:flex-row sm:justify-end sm:pb-3 sm:[&>[data-slot=button]]:h-8 sm:[&>[data-slot=button]]:w-auto sm:[&>[data-slot=button]]:text-sm",
        className
      )}
      {...props}
    />
  )
}

export {
  FormSheet,
  FormSheetTrigger,
  FormSheetClose,
  FormSheetContent,
  FormSheetHeader,
  FormSheetBody,
  FormSheetDescription,
  FormSheetFooter,
}
