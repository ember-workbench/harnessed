/**
 * The reply's headers with each cookie apart: a mock reply joins them with a
 * newline, which no header may hold, and the browser never answers a request
 * that is given one. The proxy writes an array as one header per value. Native
 * automation keeps one value per name, so several cookies are refused there.
 */
export function mockHeaders(
  headers: Record<string, string>,
  native: boolean,
): Record<string, string | string[]> {
  const cookies = headers['set-cookie']?.split('\n') ?? []
  if (cookies.length < 2) return headers
  if (native) {
    throw new Error(
      `harnessed: a mocked reply sets ${cookies.length} cookies, but TestCafe's native automation ` +
        'can send only one in a reply. Send one cookie in each reply, call t.setCookies(), or run ' +
        'TestCafe with --disable-native-automation.',
    )
  }
  return { ...headers, 'set-cookie': cookies }
}
