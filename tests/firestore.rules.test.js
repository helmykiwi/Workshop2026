import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it, expect } from 'vitest';
import { changeOrder } from '../src/workshop-data.js';

let environment;

const listing = {
  name: 'Coffee grounds',
  category: 'By-product',
  quantity: 20,
  remainingQuantity: 20,
  unit: 'kg',
  location: 'Bangsar',
  price: 40,
  sellerId: 'seller-1',
  business: 'Kopi Kita',
  status: 'available',
};

beforeAll(async () => {
  environment = await initializeTestEnvironment({
    projectId: 'demo-workshop2026-foodlink',
    firestore: {
      host: '127.0.0.1',
      port: 8080,
      rules: readFileSync(resolve('firestore.rules'), 'utf8'),
    },
  });
});

beforeEach(async () => {
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'listings', 'listing-1'), listing);
  });
});

afterAll(async () => environment.cleanup());

describe('Sisaniaga Firestore boundaries', () => {
  it('allows the owner to publish a correctly owned listing', async () => {
    const db = environment.authenticatedContext('seller-1').firestore();
    await assertSucceeds(setDoc(doc(db, 'listings', 'listing-2'), listing));
  });

  it('rejects ownership transfer and arbitrary listing edits', async () => {
    const db = environment.authenticatedContext('buyer-1').firestore();
    await assertFails(updateDoc(doc(db, 'listings', 'listing-1'), {
      price: 1,
      sellerId: 'buyer-1',
    }));
  });

  it('rejects a standalone reservation without its matching order', async () => {
    const db = environment.authenticatedContext('buyer-1').firestore();
    await assertFails(updateDoc(doc(db, 'listings', 'listing-1'), {
      status: 'available',
      remainingQuantity: 15,
    }));
    await assertFails(updateDoc(doc(db, 'listings', 'listing-1'), {
      status: 'available',
      remainingQuantity: 15,
      lastOrderId: 'no-such-order',
    }));
  });

  it('rejects a stock drop that reuses an existing order', async () => {
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'orders', 'old-order'), {
        listingId: 'listing-1',
        buyerId: 'buyer-1',
        sellerId: 'seller-1',
        quantity: 5,
        status: 'confirmed',
      });
    });
    const db = environment.authenticatedContext('buyer-1').firestore();
    await assertFails(updateDoc(doc(db, 'listings', 'listing-1'), {
      status: 'available',
      remainingQuantity: 15,
      lastOrderId: 'old-order',
    }));
  });

  it('requires one distinct stock deduction per order', async () => {
    const db = environment.authenticatedContext('buyer-1').firestore();
    await assertFails(runTransaction(db, async tx => {
      tx.update(doc(db,'listings','listing-1'), {remainingQuantity: 15, lastOrderId:'first'});
      for (const id of ['first','second']) tx.set(doc(db,'orders',id), {
        listingId:'listing-1', itemName:listing.name, buyerId:'buyer-1', buyerName:'Aina',
        sellerId:listing.sellerId, sellerName:listing.business, quantity:5, unit:'kg',
        unitPrice:40, total:200, status:'confirmed', createdAt:serverTimestamp()
      });
    }));
    expect((await getDoc(doc(db,'listings','listing-1'))).data().remainingQuantity).toBe(20);
  });

  it('allows one atomic reservation with a listing-derived order', async () => {
    const db = environment.authenticatedContext('buyer-1').firestore();
    // Mirrors Reserve() in src/main.jsx.
    await assertSucceeds(runTransaction(db, async (transaction) => {
      const listingRef = doc(db, 'listings', 'listing-1');
      const live = (await transaction.get(listingRef)).data();
      const quantity = 5;

      transaction.update(listingRef, {
        status: 'available',
        remainingQuantity: live.remainingQuantity - quantity,
        lastOrderId: 'order-1',
      });
      transaction.set(doc(db, 'orders', 'order-1'), {
        listingId: 'listing-1',
        itemName: live.name,
        buyerId: 'buyer-1',
        buyerName: 'Aina Bakery',
        sellerId: live.sellerId,
        sellerName: live.business,
        quantity,
        unit: live.unit,
        unitPrice: live.price,
        total: live.price * quantity,
        status: 'confirmed',
        createdAt: serverTimestamp(),
      });
    }));

    await assertSucceeds(getDoc(doc(db, 'orders', 'order-1')));
  });

  it('rejects a forged order and immutable order changes', async () => {
    const buyerDb = environment.authenticatedContext('buyer-1').firestore();
    await assertFails(setDoc(doc(buyerDb, 'orders', 'listing-1'), {
      listingId: 'listing-1',
      itemName: listing.name,
      buyerId: 'buyer-1',
      buyerName: 'Aina Bakery',
      sellerId: 'buyer-1',
      sellerName: listing.business,
      total: 1,
      status: 'reserved',
      createdAt: serverTimestamp(),
    }));

    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'orders', 'sealed-order'), {
        listingId: 'listing-1',
        buyerId: 'buyer-1',
        sellerId: 'seller-1',
        status: 'reserved',
      });
    });
    await assertFails(updateDoc(doc(buyerDb, 'orders', 'sealed-order'), {
      sellerId: 'buyer-1',
    }));
  });
});

describe('Sisaniaga roles and admin', () => {
  const seedUsers = () => environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'users', 'admin-1'), { name: 'Admin', role: 'admin', status: 'active' });
    await setDoc(doc(db, 'users', 'user-1'), { name: 'User', role: 'user', status: 'active' });
    await setDoc(doc(db, 'users', 'gone-1'), { name: 'Gone', role: 'user', status: 'deactivated' });
  });
  beforeEach(seedUsers);

  it('allows editing an active profile and blocks edits after deactivation', async () => {
    const db = environment.authenticatedContext('user-1').firestore();
    const profile = doc(db, 'users', 'user-1');
    await assertSucceeds(updateDoc(profile, {name: 'Updated'}));
    const admin = environment.authenticatedContext('admin-1').firestore();
    await updateDoc(doc(admin, 'users', 'user-1'), {status: 'deactivated'});
    await assertFails(updateDoc(profile, {name: 'Changed'}));
    await assertSucceeds(getDoc(profile));
    await updateDoc(doc(admin, 'users', 'user-1'), {status: 'active'});
    await assertSucceeds(updateDoc(profile, {name: 'Restored'}));
  });

  it('lets a new user create a plain profile but not an admin one', async () => {
    const db = environment.authenticatedContext('new-1').firestore();
    await assertFails(setDoc(doc(db, 'users', 'new-1'), { name: 'New', role: 'admin' }));
    await assertSucceeds(setDoc(doc(db, 'users', 'new-1'), { name: 'New' }));
  });

  it('stops users promoting themselves or changing their own status', async () => {
    const db = environment.authenticatedContext('user-1').firestore();
    await assertFails(updateDoc(doc(db, 'users', 'user-1'), { role: 'admin' }));
    await assertFails(updateDoc(doc(db, 'users', 'user-1'), { status: 'deactivated' }));
    await assertSucceeds(updateDoc(doc(db, 'users', 'user-1'), { name: 'Renamed' }));
    await assertFails(getDoc(doc(db, 'users', 'admin-1')));
  });

  it('lets admins edit account details and protects sensitive fields', async () => {
    const db = environment.authenticatedContext('admin-1').firestore();
    await assertSucceeds(getDoc(doc(db, 'users', 'user-1')));
    await assertSucceeds(updateDoc(doc(db, 'users', 'user-1'), { role: 'admin' }));
    await assertSucceeds(updateDoc(doc(db, 'users', 'gone-1'), { status: 'active' }));
    await assertSucceeds(updateDoc(doc(db, 'users', 'user-1'), { name: 'Updated' }));
    await assertFails(updateDoc(doc(db, 'users', 'user-1'), { email: 'changed@example.com' }));
    await assertFails(updateDoc(doc(db, 'users', 'user-1'), { role: 'owner' }));
    await assertFails(updateDoc(doc(db, 'users', 'admin-1'), { role: 'user' }));
  });

  it('blocks a deactivated user from listing and lets an admin remove any listing', async () => {
    const gone = environment.authenticatedContext('gone-1').firestore();
    await assertFails(setDoc(doc(gone, 'listings', 'listing-9'), { ...listing, sellerId: 'gone-1' }));
    const admin = environment.authenticatedContext('admin-1').firestore();
    await assertSucceeds(deleteDoc(doc(admin, 'listings', 'listing-1')));
  });

  it('stops admins from listing or ordering', async () => {
    const admin = environment.authenticatedContext('admin-1').firestore();
    await assertFails(setDoc(doc(admin, 'listings', 'listing-admin'), { ...listing, sellerId: 'admin-1' }));
    await assertFails(runTransaction(admin, async (transaction) => {
      const listingRef = doc(admin, 'listings', 'listing-1');
      const live = (await transaction.get(listingRef)).data();
      transaction.update(listingRef, { status: 'available', remainingQuantity: live.remainingQuantity - 1, lastOrderId: 'admin-order' });
      transaction.set(doc(admin, 'orders', 'admin-order'), {
        listingId: 'listing-1', itemName: live.name, buyerId: 'admin-1', buyerName: 'Admin',
        sellerId: live.sellerId, sellerName: live.business, quantity: 1, unit: live.unit,
        unitPrice: live.price, total: live.price, status: 'confirmed', createdAt: serverTimestamp(),
      });
    }));
  });

  it('allows joining a group once and only the owner can remove it', async () => {
    const ref = uid => doc(environment.authenticatedContext(uid).firestore(), 'groupBuys','g');
    const owner = ref('seller-1'), buyer = ref('buyer-1');
    await assertSucceeds(setDoc(owner,{ownerId:'seller-1',status:'open',memberIds:['seller-1'],item:'Flour',quantity:2}));
    await assertSucceeds(updateDoc(buyer,{memberIds:['seller-1','buyer-1']}));
    await assertFails(updateDoc(buyer,{memberIds:['seller-1','buyer-1','buyer-1']}));
    await assertFails(deleteDoc(buyer));
    await assertSucceeds(deleteDoc(owner));
  });

  it('lets only admins write categories', async () => {
    const category = { name: 'Packaging', active: true, priceModel: true };
    const user = environment.authenticatedContext('user-1').firestore();
    await assertFails(setDoc(doc(user, 'categories', 'packaging'), category));
    const admin = environment.authenticatedContext('admin-1').firestore();
    await assertSucceeds(setDoc(doc(admin, 'categories', 'packaging'), category));
    await assertSucceeds(updateDoc(doc(admin, 'categories', 'packaging'), {active:false}));
    await assertFails(deleteDoc(doc(user, 'categories', 'packaging')));
    await assertSucceeds(deleteDoc(doc(admin, 'categories', 'packaging')));
    await assertFails(setDoc(doc(admin, 'categories', 'bad'), { name: '', active: true, priceModel: false }));
    await assertSucceeds(getDoc(doc(environment.unauthenticatedContext().firestore(), 'categories', 'packaging')));
  });
});

describe('Sisaniaga listing edit and price records', () => {
  beforeEach(() => environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'users', 'admin-1'), { name: 'Admin', role: 'admin', status: 'active' });
    // 20 listed, 5 already sold.
    await setDoc(doc(db, 'listings', 'listing-1'), { ...listing, remainingQuantity: 15 });
  }));

  it('lets the owner edit details while keeping the sold amount', async () => {
    const db = environment.authenticatedContext('seller-1').firestore();
    await assertSucceeds(updateDoc(doc(db, 'listings', 'listing-1'), {
      name: 'Coffee grounds (dried)', condition: 'used', price: 30, quantity: 30, remainingQuantity: 25,
    }));
  });

  it('rejects edits that change the sold amount, bad values or come from others', async () => {
    const owner = environment.authenticatedContext('seller-1').firestore();
    await assertFails(updateDoc(doc(owner, 'listings', 'listing-1'), { quantity: 30, remainingQuantity: 30 }));
    await assertFails(updateDoc(doc(owner, 'listings', 'listing-1'), { quantity: 5, remainingQuantity: 0 }));
    await assertFails(updateDoc(doc(owner, 'listings', 'listing-1'), { condition: 'broken' }));
    await assertFails(updateDoc(doc(owner, 'listings', 'listing-1'), { sellerId: 'seller-2' }));
    const other = environment.authenticatedContext('buyer-1').firestore();
    await assertFails(updateDoc(doc(other, 'listings', 'listing-1'), { price: 1 }));
  });

  it('lets only admins write valid price records, and signed-in users read them', async () => {
    const record = { category: 'Packaging', unit: 'units', condition: 'used', quantity: 100, pricePerUnit: 0.4, source: 'Supplier quote' };
    const user = environment.authenticatedContext('buyer-1').firestore();
    await assertFails(setDoc(doc(user, 'priceRecords', 'r1'), record));
    const admin = environment.authenticatedContext('admin-1').firestore();
    await assertSucceeds(setDoc(doc(admin, 'priceRecords', 'r1'), record));
    await assertFails(setDoc(doc(admin, 'priceRecords', 'r2'), { ...record, condition: 'broken' }));
    await assertFails(setDoc(doc(admin, 'priceRecords', 'r3'), { ...record, quantity: 0 }));
    await assertSucceeds(getDoc(doc(user, 'priceRecords', 'r1')));
    await assertFails(getDoc(doc(environment.unauthenticatedContext().firestore(), 'priceRecords', 'r1')));
  });
});

describe("Workshop modules: orders, messages, locations and reports", () => {
  beforeEach(() =>
    environment.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await setDoc(doc(db, "listings", "listing-1"), {
        ...listing,
        remainingQuantity: 15,
      });
      await setDoc(doc(db, "orders", "order-1"), {
        listingId: "listing-1",
        itemName: listing.name,
        buyerId: "buyer-1",
        sellerId: "seller-1",
        quantity: 5,
        unitPrice: 40,
        total: 200,
        status: "confirmed",
      });
    }),
  );
  it("adjusts quantity atomically and restores stock once on cancellation", async () => {
    const db = environment.authenticatedContext("buyer-1").firestore();
    await assertSucceeds(changeOrder(db, "order-1", { quantity: 7 }));
    expect(
      (await getDoc(doc(db, "listings", "listing-1"))).data().remainingQuantity,
    ).toBe(13);
    await assertSucceeds(changeOrder(db, "order-1", { status: "cancelled" }));
    expect(
      (await getDoc(doc(db, "listings", "listing-1"))).data().remainingQuantity,
    ).toBe(20);
    await expect(
      changeOrder(db, "order-1", { status: "cancelled" }),
    ).rejects.toThrow("Only confirmed");
    await assertFails(
      updateDoc(doc(db, "listings", "listing-1"), {
        remainingQuantity: 27,
        lastAdjustmentId: "order-1",
        lastAdjustmentAt: serverTimestamp(),
      }),
    );
  });
  it("rejects standalone quantity edits, overselling, unrelated actors and buyer completion", async () => {
    const buyer = environment.authenticatedContext("buyer-1").firestore();
    await assertFails(
      updateDoc(doc(buyer, "orders", "order-1"), {
        quantity: 6,
        total: 240,
        updatedAt: serverTimestamp(),
      }),
    );
    await expect(
      changeOrder(buyer, "order-1", { quantity: 50 }),
    ).rejects.toThrow("Not enough stock");
    await assertFails(changeOrder(buyer, "order-1", { status: "completed" }));
    const other = environment.authenticatedContext("other").firestore();
    await assertFails(changeOrder(other, "order-1", { status: "cancelled" }));
    const seller = environment.authenticatedContext("seller-1").firestore();
    await assertFails(changeOrder(seller, "order-1", { quantity: 8 }));
    await assertSucceeds(
      changeOrder(seller, "order-1", { status: "completed" }),
    );
    await expect(
      changeOrder(buyer, "order-1", { status: "cancelled" }),
    ).rejects.toThrow("Only confirmed");
  });
  it("allows cancellation after a listing has been removed", async () => {
    await environment.withSecurityRulesDisabled((c) =>
      deleteDoc(doc(c.firestore(), "listings", "listing-1")),
    );
    await assertSucceeds(
      changeOrder(
        environment.authenticatedContext("buyer-1").firestore(),
        "order-1",
        { status: "cancelled" },
      ),
    );
  });
  it("protects enquiry participants and preserves message ownership", async () => {
    const buyer = environment.authenticatedContext("buyer-1").firestore(),
      seller = environment.authenticatedContext("seller-1").firestore(),
      other = environment.authenticatedContext("other").firestore();
    const message = {
      listingId: "listing-1",
      itemName: listing.name,
      senderId: "buyer-1",
      senderName: "Buyer",
      recipientId: "seller-1",
      text: "Can I collect tomorrow?",
      read: false,
      createdAt: serverTimestamp(),
    };
    await assertSucceeds(setDoc(doc(buyer, "enquiries", "e1"), message));
    await assertFails(
      setDoc(doc(buyer, "enquiries", "fake"), {
        ...message,
        recipientId: "other",
      }),
    );
    await assertFails(getDoc(doc(other, "enquiries", "e1")));
    await assertSucceeds(
      updateDoc(doc(seller, "enquiries", "e1"), { read: true }),
    );
    await assertFails(
      updateDoc(doc(seller, "enquiries", "e1"), { text: "changed" }),
    );
    await assertSucceeds(
      updateDoc(doc(buyer, "enquiries", "e1"), {
        text: "Can I collect today?",
        read: false,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(buyer, "enquiries", "e1"), { recipientId: "other" }),
    );
    await assertFails(deleteDoc(doc(other, "enquiries", "e1")));
    await assertSucceeds(deleteDoc(doc(seller, "enquiries", "e1")));
  });
  it("publishes valid business coordinates only for their owner", async () => {
    const buyer = environment.authenticatedContext("buyer-1").firestore();
    const location = {
      business: "Bakery",
      area: "KL",
      address: "Pickup point",
      lat: 3.14,
      lng: 101.69,
      updatedAt: serverTimestamp(),
    };
    await assertSucceeds(
      setDoc(doc(buyer, "businessLocations", "buyer-1"), location),
    );
    await assertFails(
      setDoc(doc(buyer, "businessLocations", "seller-1"), location),
    );
    await assertFails(
      updateDoc(doc(buyer, "businessLocations", "buyer-1"), { lat: 100 }),
    );
    await assertSucceeds(
      getDoc(
        doc(
          environment.unauthenticatedContext().firestore(),
          "businessLocations",
          "buyer-1",
        ),
      ),
    );
    await assertSucceeds(updateDoc(doc(buyer, "businessLocations", "buyer-1"), {lat:3.12}));
    await assertSucceeds(deleteDoc(doc(buyer, "businessLocations", "buyer-1")));
  });
  it("keeps saved reports private and buyer preferences opt-in", async () => {
    const buyer = environment.authenticatedContext("buyer-1").firestore(),
      other = environment.authenticatedContext("other").firestore();
    const report = {
      ownerId: "buyer-1",
      name: "Monthly",
      filters: { category: "", status: "", from: "", to: "" },
      updatedAt: serverTimestamp(),
    };
    await assertSucceeds(setDoc(doc(buyer, "savedReports", "r1"), report));
    await assertFails(getDoc(doc(other, "savedReports", "r1")));
    await assertFails(
      setDoc(doc(other, "savedReports", "r1"), { ...report, ownerId: "other" }),
    );
    await assertSucceeds(
      updateDoc(doc(buyer, "savedReports", "r1"), { name: "Updated" }),
    );
    await assertSucceeds(deleteDoc(doc(buyer, "savedReports", "r1")));
    const preference = {
      ownerId: "buyer-1",
      business: "Bakery",
      area: "KL",
      needs: "Flour",
    };
    await assertSucceeds(
      setDoc(doc(buyer, "buyerPreferences", "buyer-1"), preference),
    );
    await assertSucceeds(updateDoc(doc(buyer, "buyerPreferences", "buyer-1"), {needs:"Oats"}));
    await assertFails(deleteDoc(doc(other, "buyerPreferences", "buyer-1")));
    await assertSucceeds(deleteDoc(doc(buyer, "buyerPreferences", "buyer-1")));
    await setDoc(doc(buyer, "buyerPreferences", "buyer-1"), preference);
    await assertFails(
      setDoc(doc(other, "buyerPreferences", "buyer-1"), {
        ...preference,
        ownerId: "other",
      }),
    );
    await assertFails(
      getDoc(
        doc(
          environment.unauthenticatedContext().firestore(),
          "buyerPreferences",
          "buyer-1",
        ),
      ),
    );
  });
});

describe("Admin moderation", () => {
 beforeEach(()=>environment.withSecurityRulesDisabled(async ctx=>{
  await setDoc(doc(ctx.firestore(),"users","admin"),{role:"admin",status:"active"});
 }));
 it("allows admin creation on behalf of active sellers and new user profiles",async()=>{
 const db=environment.authenticatedContext("admin").firestore();
 await assertSucceeds(setDoc(doc(db,"users","new-seller"),{role:"user",status:"active",name:"Seller"}));
 await assertSucceeds(setDoc(doc(db,"listings","on-behalf"),{...listing,sellerId:"new-seller"}));
 await assertFails(setDoc(doc(db,"listings","on-behalf-admin"),{...listing,sellerId:"admin"}));
 await assertSucceeds(setDoc(doc(db,"groupBuys","admin-group"),{ownerId:"admin",memberIds:["admin"],item:"Oil",quantity:2,status:"open"}));
 });
 it("blocks deleted users and prevents self deletion", async()=>{
  const admin=environment.authenticatedContext("admin").firestore();
  await environment.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),"users","buyer"),{role:"user",status:"active"}));
  await assertSucceeds(updateDoc(doc(admin,"users","buyer"),{status:"deleted"}));
  await assertFails(updateDoc(doc(admin,"users","admin"),{status:"deleted"}));
  const buyer=environment.authenticatedContext("buyer").firestore();
  await assertFails(updateDoc(doc(buyer,"users","buyer"),{status:"active"}));
  await assertFails(setDoc(doc(buyer,"listings","new"),{...listing,sellerId:"buyer"}));
 });
 it("lets admins edit listings without changing stock ownership", async()=>{
  const db=environment.authenticatedContext("admin").firestore(),ref=doc(db,"listings","listing-1");
  await assertSucceeds(updateDoc(ref,{name:"Corrected",condition:"used",price:10}));
  await assertFails(updateDoc(ref,{remainingQuantity:100}));
  await assertFails(updateDoc(ref,{sellerId:"admin"}));
  await assertFails(updateDoc(ref,{price:-1}));
 });
 it("lets admins edit and delete groups while rejecting unrelated members",async()=>{
  await environment.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),"groupBuys","g"),{item:"Oil",quantity:2,unit:"L",deadline:"2027-01-01",status:"open",memberIds:["owner"],ownerId:"owner"}));
  const db=environment.authenticatedContext("admin").firestore();
  await assertSucceeds(updateDoc(doc(db,"groupBuys","g"),{quantity:3,status:"closed"}));
  await assertFails(deleteDoc(doc(environment.authenticatedContext("other").firestore(),"groupBuys","g")));
  await assertSucceeds(deleteDoc(doc(db,"groupBuys","g")));
 });
});

describe("Permanently deleted identities",()=>{
 it("blocks stale tokens from rebuilding a profile or publishing stock",async()=>{
  await environment.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),"deletedAccounts","removed"),{state:"completed"}));
  const db=environment.authenticatedContext("removed").firestore();
  await assertFails(setDoc(doc(db,"users","removed"),{role:"user",status:"active"}));
  await assertFails(setDoc(doc(db,"listings","revived"),{...listing,sellerId:"removed"}));
 });
});
