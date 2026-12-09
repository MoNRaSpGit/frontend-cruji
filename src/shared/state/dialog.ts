// Carteles propios de CRUJI (09/12/2026, pedido explicito: "nunca puede ser un
// modal de Windows ni una ventana de ellos"). Reemplazan a window.confirm y
// window.alert. Se usan desde cualquier lado, incluso fuera de React:
//   if (await askConfirm("¿Seguro?")) { ... }
//   showNotice("No se pudo guardar.");
// Los dibuja <DialogHost /> (montado una sola vez en App.tsx).

export type DialogRequest =
  | { kind: "confirm"; message: string; confirmLabel: string; cancelLabel: string; resolve: (accepted: boolean) => void }
  | { kind: "notice"; message: string; resolve: () => void };

type Listener = (queue: DialogRequest[]) => void;

let queue: DialogRequest[] = [];
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((listener) => listener(queue));
}

function push(request: DialogRequest) {
  queue = [...queue, request];
  emit();
}

export function subscribeDialogs(listener: Listener) {
  listeners.add(listener);
  listener(queue);
  return () => {
    listeners.delete(listener);
  };
}

// Saca de la fila el cartel ya respondido (lo llama el DialogHost).
export function closeDialog(request: DialogRequest) {
  queue = queue.filter((item) => item !== request);
  emit();
}

export function askConfirm(message: string, options: { confirmLabel?: string; cancelLabel?: string } = {}): Promise<boolean> {
  return new Promise((resolve) => {
    push({ kind: "confirm", message, confirmLabel: options.confirmLabel ?? "Sí", cancelLabel: options.cancelLabel ?? "No", resolve });
  });
}

export function showNotice(message: string): Promise<void> {
  return new Promise((resolve) => {
    push({ kind: "notice", message, resolve: () => resolve() });
  });
}
