# What Should I Watch? — Project 3

Browse science-fiction films by title or mood. Select **Save** to add a movie to **My Watchlist**. Sign in again to return to your saved movies. Each account has its own list.

## Run locally

Use Node.js 22 or newer. Open the folder with `package.json`, copy `.env.example` to `.env`, and configure the services below. Then run:

```sh
npm ci
npm start
```

Open [http://localhost:5178/](http://localhost:5178/). The Node.js server supplies the movie search and watchlist API.

| Service | Settings |
| --- | --- |
| TMDB | Set `TMDB_API_KEY` to a TMDB v3 API key. The server uses it for search and movie details. |
| Auth0 | Create a **Single Page Application** and an API with **RS256** signing. Set `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, and `AUTH0_AUDIENCE` to the tenant domain, application Client ID and API Identifier. Authorize the application to request user access to the API. |
| MongoDB Atlas | Set `MONGODB_URI` and `MONGODB_DB`. If the credentials are separate, also set `MONGODB_USERNAME` and `MONGODB_PASSWORD`. The database user needs permission to read and write the watchlist and create its unique index. |

In the Auth0 application, add `http://localhost:5178` to **Allowed Callback URLs**, **Allowed Logout URLs**, and **Allowed Web Origins**. Enable a sign-in connection for the app. For deployment, add the deployed origin to those same fields.

## Deploy to Netlify

The repository includes the build and function configuration. Netlify publishes the frontend from `dist/` and runs the API from `netlify/functions/`. Configure the environment variables above for Netlify Functions and make sure the Atlas database is reachable from that deployment. Keep the private `.env` file on your computer.

## Credits

The sci-fi search, mood filters and visual design build on the Project 1 team version. Project 3 adds Auth0 sign-in and MongoDB watchlists. Azonix font credits are in the font folder. Movie data and posters are provided by TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.

[Auth0 JavaScript Quickstart](https://auth0.com/docs/quickstart/spa/vanillajs) · [MongoDB Node.js Driver](https://www.mongodb.com/docs/drivers/node/current/) · [TMDB API documentation](https://developer.themoviedb.org/docs/getting-started)
