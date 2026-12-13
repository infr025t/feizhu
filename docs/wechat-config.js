// Public CloudBase environment ID only. Leave empty until the login function is deployed.
export const wechatEnv = '';
export const loginEnabled = /^[a-z][a-z0-9-]{2,62}$/.test(wechatEnv);
