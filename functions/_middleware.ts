/** Keep one browser origin so the session cookie and saved books stay together. */
export async function onRequest(context: {
  request: Request;
  next: () => Promise<Response>;
}): Promise<Response> {
  const url = new URL(context.request.url);
  if (url.hostname === 'www.ziminvoice.com') {
    url.hostname = 'ziminvoice.com';
    return Response.redirect(url.toString(), 301);
  }
  return context.next();
}
