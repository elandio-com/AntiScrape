export async function onRequest(context) {
    const url = new URL(context.request.url);

    // Skip middleware entirely for API routes - let them be handled by the API function
    if (url.pathname.startsWith('/api/')) {
        // Don't process, just pass through
        return await context.next();
    }

    // Handle /u/{id} routing - rewrite to /u/index.html
    if (url.pathname.startsWith('/u/') && url.pathname !== '/u/' && !url.pathname.endsWith('.html')) {
        // Extract the ID from the path
        const pathParts = url.pathname.split('/');
        const id = pathParts[pathParts.length - 1];

        // Rewrite to /u/index.html but keep the original URL
        const newUrl = new URL('/u/index.html', url.origin);
        newUrl.search = url.search;

        // Fetch the unlock page
        const response = await context.env.ASSETS.fetch(newUrl);

        // Return the response with original URL
        return new Response(response.body, {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers
        });
    }

    // For all other requests, pass through to assets
    return context.env.ASSETS.fetch(context.request);
}
