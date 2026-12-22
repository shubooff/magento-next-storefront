const origin = "https://magento.example";

// The destination as a template after the origin, and as a whole URL; a dot in the path escaped.
export const config = {
  routes: [
    { src: "^/psp/notify/?$", methods: ["POST"], dest: `${origin}/psp/notify/` },
    { src: "^/psp-return/?$", methods: ["POST"], dest: "https://magento.example/psp-return/" },
    { src: "^/carrier/hook/?$", methods: ["POST"], dest: `${origin}/carrier/hook/` },
  ],
};
