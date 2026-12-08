// Run every test in a zone far from São Paulo, so code that forgets the business time zone fails.
export default function setup() {
  process.env.TZ = 'Pacific/Auckland';
}
