import { parseBookCsv } from '../goodreads';

const csv = [
  'Book Id,Title,Author,ISBN13,My Rating,Number of Pages,Year Published,Exclusive Shelf,Date Read',
  '1,"Dune, Deluxe",Frank Herbert,"=""9780441013593""",5,688,1965,read,2023/04/01',
  '2,Piranesi,Susanna Clarke,"=""""",0,272,2020,to-read,',
].join('\n');

describe('parseBookCsv', () => {
  it('reads a Goodreads export, quotes and all', () => {
    const { source, books } = parseBookCsv(csv);
    expect(source).toBe('goodreads');
    expect(books.map((b) => b.title)).toEqual(['Dune, Deluxe', 'Piranesi']);
    expect(books[0]!.status).toBe('done');
    expect(books[1]!.status).toBe('to_try');
  });
});
