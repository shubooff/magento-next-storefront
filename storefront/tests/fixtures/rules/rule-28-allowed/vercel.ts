export const config = {
  routes: [
    { src: "^/psp/notify/?$", methods: ["POST"], dest: "$MAGENTO_ORIGIN/psp/notify/" },
    { src: "^/psp-return/?$", methods: ["POST"], dest: "$MAGENTO_ORIGIN/psp-return/" },
    { src: "^/carrier/hook/?$", methods: ["POST"], dest: "$MAGENTO_ORIGIN/carrier/hook/" },
  ],
};
