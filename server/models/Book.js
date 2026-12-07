import mongoose from 'mongoose';
import { notInTheFuture, toJSONOptions, wholeNumber } from './toJSON.js';

export const GENRES = ['fiction', 'non-fiction', 'science', 'history', 'fantasy', 'other'];
export const MAX_TAGS = 5;

const bookSchema = new mongoose.Schema(
  {
    // The user who owns the book. Set by the server from the token, never from a request body.
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'owner is required'],
    },
    title: {
      type: String,
      required: [true, 'title is required'],
      trim: true,
      minLength: [1, 'title must be 1 to 100 characters'],
      maxLength: [100, 'title must be 1 to 100 characters'],
    },
    // A reference: only the author's ObjectId is stored in the book document.
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Author',
      required: [true, 'author is required'],
    },
    year: {
      type: Number,
      required: [true, 'year is required'],
      min: [1000, 'year must be 1000 or later'],
      validate: [wholeNumber, notInTheFuture],
    },
    genre: {
      type: String,
      enum: { values: GENRES, message: `genre must be one of: ${GENRES.join(', ')} (got "{VALUE}")` },
      default: 'other',
    },
    read: { type: Boolean, default: false },
    rating: {
      type: Number,
      default: null,
      min: [1, 'rating must be from 1 to 5'],
      max: [5, 'rating must be from 1 to 5'],
      validate: [
        wholeNumber,
        {
          // `this` is the whole document when save() validates it, so this rule
          // also works when a PATCH sends only `read` or only `rating`.
          validator(value) {
            return value === null || this.read === true;
          },
          message: 'rating is only allowed when read is true',
        },
      ],
    },
    // Embedded: the tags live inside the book document itself.
    tags: {
      type: [
        {
          type: String,
          trim: true,
          lowercase: true,
          minLength: [1, 'each tag must be 1 to 20 characters'],
          maxLength: [20, 'each tag must be 1 to 20 characters'],
        },
      ],
      validate: {
        validator: (tags) => tags.length <= MAX_TAGS,
        message: `a book can have at most ${MAX_TAGS} tags`,
      },
    },
  },
  { timestamps: true, toJSON: toJSONOptions },
);

// One user may not have two books with the same title and author; two different users
// may. The collation with strength 2 compares the title case-insensitively (11000 on a clash).
// owner comes first, so the same index also serves "all books of this user" queries.
bookSchema.index(
  { owner: 1, title: 1, author: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } },
);

export default mongoose.model('Book', bookSchema);
