/** Распознавание речи внутри браузера. На телефоне его нет: запись уходит на сервер. */
export async function browserAsrReady(_lang: string): Promise<boolean> {
  return false;
}

export async function recognizeInBrowser(_file: Blob): Promise<string[]> {
  return [];
}
