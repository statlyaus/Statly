const { configure } = require('@testing-library/react-native');

// The first page a file draws loads its code then, which takes seconds with nothing cached, as in CI.
// The default waits of 1 second for an element and 5 for a test can run out before it appears.
configure({ asyncUtilTimeout: 10_000 });
