const inOrpc = (filename) =>
	filename != null && /[\\/]@orpc[\\/]/.test(filename);

module.exports = {
	presets: ["babel-preset-expo"],
	plugins: [require("@varlock/expo-integration/babel-plugin")],
	overrides: [
		{
			test: inOrpc,
			plugins: ["@babel/plugin-transform-parameters"],
		},
	],
};
