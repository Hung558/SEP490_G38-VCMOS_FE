/**
 * A request sent with `responseType: 'blob'` (the PDF downloads) gets the BE's
 * JSON error inside a Blob too. Read it back into `response.data` so the usual
 * error readers find `message`; anything that is not JSON becomes null.
 */
export const readBlobError = async (error: unknown) => {
  const response = (error as { response?: { data?: unknown } })?.response;
  if (response && response.data instanceof Blob) {
    try {
      response.data = JSON.parse(await response.data.text());
    } catch {
      response.data = null;
    }
  }
  return error;
};
