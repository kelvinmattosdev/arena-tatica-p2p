const clock = globalThis as unknown as {
  onmessage: (event: MessageEvent<number>) => void;
  postMessage(message: null): void;
};

clock.onmessage = ({ data: wait }) => {
  setTimeout(() => clock.postMessage(null), wait);
};

export {};
