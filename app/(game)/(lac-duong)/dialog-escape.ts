import { useEffectEvent, useLayoutEffect, useRef } from "react";

const dismissibleDialogs = new Map<HTMLElement, () => void>();
const dialogWindows: HTMLElement[] = [];
// Above the HUD and below scene transitions and notifications.
const firstDialogLayer = 13;

function updateDialogLayers(from: number) {
  for (let index = from; index < dialogWindows.length; index++) {
    dialogWindows[index].style.zIndex = String(firstDialogLayer + index);
  }
}

export function raiseDialogWindow(element: HTMLElement | null | undefined) {
  if (!element || dialogWindows.at(-1) === element) return;
  const index = dialogWindows.indexOf(element);
  if (index === -1) return;
  dialogWindows.splice(index, 1);
  dialogWindows.push(element);
  updateDialogLayers(index);
}

function useRegisteredDialog<T extends HTMLElement>(onClose: () => void, open: boolean, stack: boolean) {
  const ref = useRef<T>(null);
  const dismiss = useEffectEvent(onClose);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!open || !element) return;
    dismissibleDialogs.set(element, () => dismiss());
    const raise = () => raiseDialogWindow(element);
    if (stack) {
      dialogWindows.push(element);
      updateDialogLayers(dialogWindows.length - 1);
      element.addEventListener("pointerdown", raise, true);
    }
    return () => {
      dismissibleDialogs.delete(element);
      if (stack) {
        element.removeEventListener("pointerdown", raise, true);
        element.style.removeProperty("z-index");
        const index = dialogWindows.indexOf(element);
        dialogWindows.splice(index, 1);
        updateDialogLayers(index);
      }
    };
  }, [open, stack]);
  return ref;
}

export function useEscapeDismiss<T extends HTMLElement>(onClose: () => void, open = true) {
  return useRegisteredDialog<T>(onClose, open, false);
}

export function useDialogWindow<T extends HTMLElement>(onClose: () => void, open = true) {
  return useRegisteredDialog<T>(onClose, open, true);
}

type Layer = { element: HTMLElement; zIndex: number };

function layersFor(dialog: HTMLElement, root: HTMLElement): Layer[] {
  const layers: Layer[] = [];
  for (let element: HTMLElement | null = dialog; element && element !== root; element = element.parentElement) {
    const style = getComputedStyle(element);
    // The scaled HUD and translated action bar each stack as a unit.
    if (element === dialog || style.zIndex !== "auto" || style.position === "fixed" || style.isolation === "isolate" ||
      style.transform !== "none" || (style.translate && style.translate !== "none")) {
      layers.unshift({ element, zIndex: Number(style.zIndex) || 0 });
    }
  }
  return layers;
}

function isAbove(layers: Layer[], otherLayers: Layer[]) {
  for (let index = 0; index < Math.min(layers.length, otherLayers.length); index++) {
    const layer = layers[index];
    const other = otherLayers[index];
    if (layer.element === other.element) continue;
    if (layer.zIndex !== other.zIndex) return layer.zIndex > other.zIndex;
    return Boolean(layer.element.compareDocumentPosition(other.element) & Node.DOCUMENT_POSITION_PRECEDING);
  }
  return layers.length > otherLayers.length;
}

export function frontDialogDismissal(root: HTMLElement) {
  let front: { layers: Layer[]; dismiss: () => void } | undefined;
  for (const [element, dismiss] of dismissibleDialogs) {
    if (!root.contains(element)) continue;
    const layers = layersFor(element, root);
    if (!front || isAbove(layers, front.layers)) front = { layers, dismiss };
  }
  return front?.dismiss;
}

export function dismissTopLayer(root: HTMLElement) {
  const focused = root.ownerDocument.activeElement?.closest<HTMLDialogElement>("dialog:modal");
  const dialogs = root.querySelectorAll<HTMLDialogElement>("dialog:modal");
  const dialog = focused && root.contains(focused) ? focused : dialogs[dialogs.length - 1];
  if (CSS.supports("selector(:popover-open)")) {
    const popovers = (dialog ?? root).querySelectorAll<HTMLElement>("[popover='auto']:popover-open, [popover='hint']:popover-open");
    const popup = popovers[popovers.length - 1];
    if (popup) {
      popup.hidePopover();
      return true;
    }
  }
  if (!dialog) return false;
  if (typeof dialog.requestClose === "function") dialog.requestClose();
  else if (dialog.dispatchEvent(new Event("cancel", { cancelable: true }))) dialog.close();
  return true;
}
