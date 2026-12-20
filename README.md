# SmartKids

SmartKids is a small online course site for students preparing for university entrance exams. Visitors can browse and search courses, read a course page, and create an account. An admin can add, edit and delete courses.

It was built by a team of three as the final project of a university web development course, where the topic was open. The front end is plain HTML, CSS and JavaScript. The back end is Node.js with Express, SQLite and login with JSON Web Tokens.

## Run it

You need Node.js 18 or newer.

```bash
npm install
JWT_SECRET=some-long-random-string npm start
```

Open <http://localhost:3000>.

On the first start the server creates `data/smartkids.db`, adds five sample courses and one admin account. Without settings, that account is `admin` with the password `admin1234`. This is for local use only. To pick your own, set `ADMIN_USER` and `ADMIN_PASS` before the first start.

## Pages

| Page                   | What it does                                          |
| ---------------------- | ----------------------------------------------------- |
| `/`                    | Home page with recommended courses and a few numbers  |
| `/search.html`         | Search by name, with filters for category, rating and price |
| `/description.html?id=` | One course, with a short subject summary from Wikipedia |
| `/login.html`          | Sign in or register                                   |
| `/admin-login.html`    | Admin sign in                                         |
| `/admin.html`          | Add, edit and delete courses                          |
| `/members.html`        | The team                                              |

The Wikipedia summary needs an internet connection. The section hides itself if Wikipedia cannot be reached. Fonts also load from Google Fonts.

## API

| Method | Path                    | Who          | Purpose                                              |
| ------ | ----------------------- | ------------ | ---------------------------------------------------- |
| GET    | `/api/courses`          | Anyone       | List courses. Filters: `q`, `category`, `rating`, `price` |
| GET    | `/api/courses/:id`      | Anyone       | One course                                           |
| POST   | `/api/courses`          | Admin        | Add a course                                         |
| PUT    | `/api/courses/:id`      | Admin        | Change a course                                      |
| DELETE | `/api/courses/:id`      | Admin        | Delete a course                                      |
| GET    | `/api/categories`       | Anyone       | List of categories                                   |
| GET    | `/api/stats`            | Anyone       | Counts for the home page                             |
| POST   | `/api/auth/register`    | Anyone       | Create a student account                             |
| POST   | `/api/auth/login`       | Anyone       | Sign in                                              |
| POST   | `/api/auth/admin-login` | Admin        | Sign in, admins only                                 |
| POST   | `/api/auth/logout`      | Anyone       | Sign out                                             |
| GET    | `/api/auth/me`          | Anyone       | The signed-in user, or `null`                        |

Course fields have length limits that match the admin form: name 50, instructor 50, category 20, description 200, chapters 500, image URL 200.

## How login and security work

- Passwords are hashed with bcrypt (cost 12). Passwords must be 8 to 72 characters.
- The login token is a JWT in an `httpOnly` cookie. It lasts 2 hours. In production the cookie is also `secure`.
- Each account has a role, `student` or `admin`, and the server checks it on every write route. The admin page is only a screen. The API is what enforces access.
- Login and registration allow 10 attempts per 15 minutes for each IP address.
- All SQL uses parameters, and the pages escape text before showing it.

## Putting it online

Set `NODE_ENV=production`, a `JWT_SECRET` of at least 32 random characters, and `ADMIN_PASS` before the first start. The server will not start without them. Serve it over HTTPS, because the cookie is `secure` in production. `.env.example` lists the settings. A `.env` file is not loaded automatically, so set them in the shell or in your host's settings.

## Tests

```bash
npm test
```

Seven tests start the server on a free port with a temporary database. They cover the public API, search, who may change courses, course validation, registration and login rules, and the session cookie. There are no browser tests yet.

## Limits

- Buying a course only shows a message. There is no payment or order table.
- There is no password reset or email check.
- The admin page is served to anyone, but its actions fail without an admin login.
- The database is a single SQLite file, so this is not built for many servers or heavy traffic.

## Design

The look is inspired by Apple's Human Interface Guidelines, with a glass effect on the navigation and controls and plain surfaces for content. It is not affiliated with or endorsed by Apple. Light and dark mode follow the system setting. The colors are Onyx `#1E1C1D`, Rose Mauve `#B86E79`, Blush Pink `#E6C1C6` and Soft Ivory `#F6EFE7`.

The Prof. Otter mascot and the logo were created by a friend of the team.

To change the team shown on the Members page, edit the `TEAM` list in `public/members.html`.

## Rights

This is a coursework project shown as a portfolio piece. No license for reuse is granted, and all rights are reserved.
