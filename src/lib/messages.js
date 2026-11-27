/**
 * Messages to the background script. Chrome ignores a Promise returned from an
 * onMessage listener, so the background answers with sendResponse, and errors
 * travel in the reply.
 */
export async function send(message) {
  const reply = await browser.runtime.sendMessage(message);
  if (reply?.error) throw new Error(reply.error);
  return reply?.value;
}

export function serve(handlers) {
  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const handler = handlers[message?.type];
    if (!handler) return false;
    handler(message).then(
      (value) => sendResponse({ value }),
      (err) => sendResponse({ error: String(err) }),
    );
    return true;
  });
}
