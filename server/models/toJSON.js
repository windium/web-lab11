// One toJSON transform shared by every model, so all resources look the same in JSON:
// `id` (a string) comes first, and MongoDB's `_id` and Mongoose's `__v` are never sent.
// `passwordHash` is removed too, so a user can never be sent with it, even by accident
// (for example a query that explicitly selected the hash).
export function toJSONTransform(doc, ret) {
  const { _id, __v, passwordHash, ...rest } = ret;
  return { id: _id.toString(), ...rest };
}

export const toJSONOptions = { transform: toJSONTransform };

// Validator used for years: a whole number that is not in the future.
export const notInTheFuture = {
  validator: (value) => value === null || value === undefined || value <= new Date().getFullYear(),
  message: (props) => `${props.path} must not be later than the current year (got ${props.value})`,
};

export const wholeNumber = {
  validator: (value) => value === null || value === undefined || Number.isInteger(value),
  message: (props) => `${props.path} must be a whole number (got ${props.value})`,
};
