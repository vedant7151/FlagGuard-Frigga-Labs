export const scenarios = ["normal", "bad_deploy", "shared_outage", "low_sample"];

export function generateSamples(scenario, random = Math.random) {
  const integer = (min, max) => min + Math.floor(random() * (max - min + 1));
  const sample = (requests, errors, p95LatencyMs) => ({ requests, errors, p95LatencyMs });

  // Small windows cannot represent sub-percent rates. Round probabilistically
  // so the expected number of errors follows the chosen rate across batches.
  function baseline(minRate, maxRate, latency) {
    const requests = integer(35, 55);
    const expected = requests * (minRate + random() * (maxRate - minRate));
    const errors = Math.floor(expected) + Number(random() < expected % 1);
    return sample(requests, errors, latency);
  }

  switch (scenario) {
    case "normal":
      return {
        control: baseline(0.004, 0.01, integer(130, 160)),
        treatment: baseline(0.005, 0.012, integer(140, 175))
      };
    case "bad_deploy": {
      const control = baseline(0.005, 0.009, integer(135, 155));
      const requests = integer(35, 55);
      const errors = integer(Math.ceil(requests * 0.075), Math.floor(requests * 0.115));
      const latency = integer(control.p95LatencyMs * 2 + 251, 720);
      return { control, treatment: sample(requests, errors, latency) };
    }
    case "shared_outage": {
      const requests = integer(35, 55);
      const min = Math.ceil(requests * 0.16);
      const max = Math.floor(requests * 0.22);
      const errors = integer(min, max);
      const similar = integer(Math.max(min, errors - 1), Math.min(max, errors + 1));
      return {
        control: sample(requests, errors, integer(900, 1200)),
        treatment: sample(requests, similar, integer(900, 1200))
      };
    }
    case "low_sample":
      return {
        control: sample(integer(2, 6), integer(1, 2), integer(130, 160)),
        treatment: sample(integer(2, 6), integer(1, 2), integer(140, 175))
      };
    default:
      throw new Error("Unknown simulator scenario");
  }
}
