const cloud = require('wx-server-sdk');
const { handle } = require('./login');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event) => {
  try {
    // Only the platform supplies identity. Never log request bodies, codes or sessions.
    return await handle(event, cloud.getWXContext(), cloud.database());
  } catch {
    return { error: 'unavailable' };
  }
};
