// the website hands everything under /api to the live rooms
export const onRequest = ({ request, env }) => env.ROOMS.fetch(request);
