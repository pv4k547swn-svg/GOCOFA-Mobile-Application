module.exports = ({ config }) => {
  const androidGoogleMapsApiKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;

  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      'expo-sharing',
      'expo-sqlite',
      ...(androidGoogleMapsApiKey
        ? [['react-native-maps', { androidGoogleMapsApiKey }]]
        : []),
    ],
  };
};
