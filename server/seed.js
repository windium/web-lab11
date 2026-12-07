// npm run seed: empties the users, authors and books collections, then inserts two normal
// users, one administrator, 5 authors and 10 books spread between the two users.
// Safe to run again and again: every run starts from empty collections.
import mongoose from 'mongoose';
import Author from './models/Author.js';
import Book from './models/Book.js';
import User from './models/User.js';
import { MONGODB_URI } from './config.js';
import { hashPassword, passwordProblem } from './passwords.js';

// The password of every seeded account comes from the environment, never from this file.
const SEED_PASSWORD = process.env.SEED_PASSWORD;

const USERS = [
  { email: 'alice@readinglist.test', role: 'user' },
  { email: 'bob@readinglist.test', role: 'user' },
  { email: 'admin@readinglist.test', role: 'admin' },
];

const AUTHORS = [
  { name: 'Ursula K. Le Guin', born: 1929 },
  { name: 'Frank Herbert', born: 1920 },
  { name: 'Carl Sagan', born: 1934 },
  { name: 'Mary Beard', born: 1955 },
  { name: 'Ted Chiang', born: 1967 },
];

// `owner` and `author` are names here; they are replaced by real ObjectIds below.
const BOOKS = [
  { owner: 'alice@readinglist.test', title: 'A Wizard of Earthsea', author: 'Ursula K. Le Guin', year: 1968, genre: 'fantasy', read: true, rating: 5, tags: ['magic', 'classic'] },
  { owner: 'alice@readinglist.test', title: 'The Left Hand of Darkness', author: 'Ursula K. Le Guin', year: 1969, genre: 'fiction', read: true, rating: 4, tags: ['sci-fi'] },
  { owner: 'alice@readinglist.test', title: 'Dune', author: 'Frank Herbert', year: 1965, genre: 'fiction', read: true, rating: 5, tags: ['sci-fi', 'desert', 'classic'] },
  { owner: 'alice@readinglist.test', title: 'Cosmos', author: 'Carl Sagan', year: 1980, genre: 'science', read: true, rating: 4, tags: ['space'] },
  { owner: 'alice@readinglist.test', title: 'SPQR', author: 'Mary Beard', year: 2015, genre: 'history' },
  // Bob also has "Dune": the same title and author is fine for two different users.
  { owner: 'bob@readinglist.test', title: 'Dune', author: 'Frank Herbert', year: 1965, genre: 'fiction' },
  { owner: 'bob@readinglist.test', title: 'Dune Messiah', author: 'Frank Herbert', year: 1969, genre: 'fiction', read: true, rating: 3 },
  { owner: 'bob@readinglist.test', title: 'Pale Blue Dot', author: 'Carl Sagan', year: 1994, genre: 'science', tags: ['space'] },
  { owner: 'bob@readinglist.test', title: 'The Dispossessed', author: 'Ursula K. Le Guin', year: 1974, genre: 'fiction' },
  { owner: 'bob@readinglist.test', title: 'Stories of Your Life and Others', author: 'Ted Chiang', year: 2002, genre: 'fiction', read: true, tags: ['short-stories'] },
];

async function seed() {
  const problem = passwordProblem(SEED_PASSWORD);
  if (SEED_PASSWORD === undefined || problem) {
    throw new Error(`SEED_PASSWORD in server/.env is ${SEED_PASSWORD === undefined ? 'missing' : `not usable (${problem})`}`);
  }

  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });

  await Book.deleteMany({});
  await Author.deleteMany({});
  await User.deleteMany({});
  // Make the database's indexes match the schemas exactly. This also drops the old
  // { title, author } index of assignment 10, which would now reject Bob's "Dune".
  await User.syncIndexes();
  await Author.syncIndexes();
  await Book.syncIndexes();

  const passwordHash = await hashPassword(SEED_PASSWORD); // one hash, reused for the sample accounts
  const users = await User.create(USERS.map((user) => ({ ...user, passwordHash })));
  const authors = await Author.create(AUTHORS);

  const userId = new Map(users.map((user) => [user.email, user._id]));
  const authorId = new Map(authors.map((author) => [author.name, author._id]));
  const books = await Book.create(
    BOOKS.map((book) => ({ ...book, owner: userId.get(book.owner), author: authorId.get(book.author) })),
  );

  console.log(
    `Seeded ${users.length} users (${USERS.map((u) => `${u.email} [${u.role}]`).join(', ')}), ` +
      `${authors.length} authors and ${books.length} books into ${mongoose.connection.name}`,
  );
}

try {
  await seed();
} catch (err) {
  console.error('Seeding failed:', err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
