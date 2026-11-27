# Split Frontend and Backend Deployment

Use this when the backend runs on your own DigitalOcean server and the frontend runs on Render, Netlify, Vercel, or any other public static hosting.

## Recommended Domains

```text
Frontend: https://school.yourdomain.com
Backend:  https://api.yourdomain.com
```

Render can also use its default URL:

```text
Frontend: https://your-app.onrender.com
Backend:  https://api.yourdomain.com
```

## Backend on DigitalOcean

1. Deploy the backend using `docs/DIGITALOCEAN_APACHE_MYSQL_DEPLOYMENT.md`.
2. Keep FastAPI bound to `127.0.0.1:8000`.
3. Put Apache or Nginx in front of it with HTTPS.
4. Set CORS in `/etc/erp-school/erp-backend.env`:

```env
ERP_CORS_ORIGINS=https://your-app.onrender.com,https://school.yourdomain.com
```

5. Restart the backend:

```bash
sudo systemctl restart erp-backend
```

## Frontend on Render or Static Hosting

Deploy only the `frontend/` folder as static files.

The frontend now supports an easy API override. Open the frontend once with:

```text
https://your-app.onrender.com/index.html?apiOrigin=https://api.yourdomain.com
```

The browser stores that API origin in `localStorage`, so normal navigation after that will keep using:

```text
https://api.yourdomain.com/api
```

To change the API server later, open the frontend again with a new `apiOrigin` value.

To reset the saved API server in the browser console:

```js
localStorage.removeItem('ERP_API_ORIGIN');
```

## Tomorrow Test Checklist

1. Open `https://api.yourdomain.com/api/auth/verify`.
2. Confirm the backend responds without a certificate warning.
3. Open the frontend with `?apiOrigin=https://api.yourdomain.com`.
4. Try login.
5. Open fee report, student search, and dashboard pages.
6. If the browser shows a CORS error, add the exact frontend URL to `ERP_CORS_ORIGINS` and restart `erp-backend`.

## Notes

- Do not expose port `8000` publicly.
- Use HTTPS for both frontend and backend.
- If frontend and backend are on different domains, CORS must include the frontend domain exactly.
- If you later move both frontend and backend to the same domain, the software still works with normal same-origin `/api`.
