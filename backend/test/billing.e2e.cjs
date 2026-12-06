// Run after the backend build, with BILLING_TEST_DATABASE_URL pointing at a local PostgreSQL database.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');
const { PrismaPg } = require('@prisma/adapter-pg');
const { Test } = require('@nestjs/testing');
const { ValidationPipe } = require('@nestjs/common');
const request = require('supertest');
const { JwtService } = require('@nestjs/jwt');
const { PrismaClient } = require('../dist/generated/prisma/client');
const { PrismaService } = require('../dist/prisma/prisma.service');
const { AppModule } = require('../dist/app.module');

async function run() {
  const url = new URL(process.env.BILLING_TEST_DATABASE_URL);
  assert(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
  const schema = 'billing_test_' + randomUUID().replaceAll('-', '');
  const config = {
    connectionString: url.href,
    options: '-c search_path=' + schema,
  };
  const sql = new Client(config);
  const db = new PrismaClient({ adapter: new PrismaPg(config, { schema }) });
  let app;
  await sql.connect();
  await sql.query('CREATE SCHEMA ' + schema);
  try {
    assert.equal(
      (await sql.query('select current_schema() as name')).rows[0].name,
      schema,
    );
    const migrations = path.resolve(__dirname, '../prisma/migrations');
    for (const dir of fs
      .readdirSync(migrations, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort()) {
      await sql.query(
        fs.readFileSync(path.join(migrations, dir, 'migration.sql'), 'utf8'),
      );
    }
    process.env.JWT_SECRET = randomUUID();
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    const group = await db.group.create({ data: { name: 'Test' } });
    const student = await db.child.create({
      data: { firstName: 'A', lastName: 'B', groupId: group.id },
    });
    await db.child.create({
      data: {
        firstName: 'C',
        lastName: 'D',
        groupId: group.id,
        status: 'INACTIVE',
      },
    });
    const trainer = await db.trainer.create({
      data: {
        firstName: 'T',
        lastName: 'T',
        specialization: 'Ballet',
        phone: 'test',
      },
    });
    const admin = await db.user.create({
      data: { login: 'test-admin', role: 'ADMIN', passwordHash: 'disabled' },
    });
    const teacher = await db.user.create({
      data: {
        login: 'test-teacher',
        trainerId: trainer.id,
        passwordHash: 'disabled',
      },
    });
    const jwt = app.get(JwtService);
    const call = (user, method, route) =>
      request(app.getHttpServer())
        [method](route)
        .set('Authorization', 'Bearer ' + jwt.sign({ sub: user.id }));
    const tariff = {
      name: 'Monthly',
      type: 'MONTHLY_GROUP',
      price: 1200.5,
      groupId: group.id,
      lessonCount: 8,
    };
    await call(teacher, 'post', '/tariffs').send(tariff).expect(403);
    const monthly = (
      await call(admin, 'post', '/tariffs').send(tariff).expect(201)
    ).body;
    await call(admin, 'post', '/tariffs').send(tariff).expect(409);
    const issued = (
      await Promise.all(
        [1, 2].map(() =>
          call(admin, 'post', '/subscriptions/generate-month').expect(201),
        ),
      )
    ).map((r) => r.body.created);
    assert.deepEqual(issued, [0, 0]);
    const plans = (await call(admin, 'get', '/subscriptions').expect(200)).body;
    assert.equal(plans.length, 1);
    const plan = plans[0],
      base = '/subscriptions/' + plan.id;
    assert.equal(plan.childId, student.id);
    assert.equal(plan.startDate.slice(8, 10), '01');
    assert.equal(new Date(+new Date(plan.endDate) + 86400000).getUTCDate(), 1);
    await call(admin, 'patch', '/tariffs/' + monthly.id)
      .send({ price: 2000 })
      .expect(200);
    const changed = (
      await call(admin, 'patch', base)
        .send({ discountAmount: 100.5 })
        .expect(200)
    ).body;
    assert.equal(changed.finalPrice, '1100');

    const pay = {
      amount: 300,
      paymentDate: plan.startDate.slice(0, 10),
      method: 'CASH',
      requestId: randomUUID(),
    };
    await call(teacher, 'post', base + '/payments')
      .send(pay)
      .expect(403);
    await call(teacher, 'get', '/subscriptions/debts').expect(403);
    await call(admin, 'post', base + '/payments')
      .send({ ...pay, amount: -1 })
      .expect(400);
    const first = (
      await call(admin, 'post', base + '/payments')
        .send(pay)
        .expect(201)
    ).body;
    const repeated = (
      await call(admin, 'post', base + '/payments')
        .send(pay)
        .expect(201)
    ).body;
    assert.equal(first.id, repeated.id);
    await call(admin, 'post', base + '/payments')
      .send({ ...pay, amount: 301 })
      .expect(409);
    assert.equal(
      (
        await call(
          admin,
          'get',
          '/subscriptions/debts?month=' + pay.paymentDate.slice(0, 7),
        ).expect(200)
      ).body[0].balance,
      '800',
    );
    const finals = await Promise.all(
      [1, 2].map(() =>
        call(admin, 'post', base + '/payments').send({
          ...pay,
          method: 'TRANSFER',
          amount: 800,
          requestId: randomUUID(),
        }),
      ),
    );
    assert.deepEqual(finals.map((r) => r.status).sort(), [201, 409]);
    assert.deepEqual(
      (await call(admin, 'get', '/subscriptions/debts').expect(200)).body,
      [],
    );
    assert.equal(
      (await call(admin, 'get', base + '/payments').expect(200)).body.length,
      2,
    );
    await call(admin, 'patch', base).send({ status: 'CANCELLED' }).expect(409);

    for (const type of ['ONE_TIME', 'INDIVIDUAL']) {
      const t = (
        await call(admin, 'post', '/tariffs')
          .send({ name: type, type, price: 200, durationDays: 3 })
          .expect(201)
      ).body;
      const dto = {
        childId: student.id,
        tariffId: t.id,
        startDate: '2028-02-28',
      };
      const extra = (
        await call(teacher, 'post', '/subscriptions').send(dto).expect(201)
      ).body;
      assert.equal(extra.trainerId, trainer.id);
      assert.equal(extra.endDate.slice(0, 10), '2028-03-01');
      await call(teacher, 'post', '/subscriptions')
        .send({ ...dto, trainerId: trainer.id + 1 })
        .expect(403);
      await call(admin, 'patch', '/tariffs/' + t.id)
        .send({ isActive: false })
        .expect(200);
      await call(teacher, 'post', '/subscriptions').send(dto).expect(400);
    }
    assert.equal(
      (await call(teacher, 'get', '/subscriptions').expect(200)).body.length,
      2,
    );
    await call(teacher, 'get', base).expect(404);
    const secondTrainer = await db.trainer.create({data:{firstName:'Другой', lastName:'Тренер', specialization:'Jazz',phone:'demo'}});
    const secondTeacher = await db.user.create({data:{login:'test-teacher-2',trainerId:secondTrainer.id,passwordHash:'disabled'}});
    const secondChild = await db.child.create({data:{firstName:'Вера',lastName:'Тестовая',groupId:group.id}});
    for (const type of ['INDIVIDUAL', 'ONE_TIME']) {
      const t = (await call(teacher,'post','/tariffs').send({type,name:'Личный '+type,price:800,lessonCount:2,durationDays:14}).expect(201)).body;
      assert.equal(t.trainerId,trainer.id);
      assert(!(await call(secondTeacher,'get','/tariffs').expect(200)).body.some(row=>row.id === t.id));
      await call(secondTeacher,'patch','/tariffs/'+t.id).send({price:1}).expect(404);
      const startDate = '2029-03-19';
      const planInput={tariffId:t.id,childId:student.id,startDate};
      await call(secondTeacher,'post','/subscriptions').send(planInput).expect(403);
      const plan=(await call(teacher,'post','/subscriptions').send(planInput).expect(201)).body;
      const ids=[plan.id];
      if(type==='ONE_TIME') ids.push((await call(teacher,'post','/subscriptions').send({...planInput,childId:secondChild.id}).expect(201)).body.id);
      const input={type,date:startDate,startTime:'11:00',endTime:'12:00',subscriptionIds:ids};
      await call(secondTeacher,'post','/schedules/extra').send(input).expect(403);
      await call(teacher,'post','/schedules/extra').send({...input, trainerId:secondTrainer.id}).expect(400);
      const l=(await call(teacher,'post','/schedules/extra').send(input).expect(201)).body;
      assert.equal(l.trainerId,trainer.id);
      const ls='/schedules/extra/'+l.id;
      const balance=async id=>(await call(teacher,'get','/subscriptions/'+id).expect(200)).body;
      assert.equal((await balance(plan.id)).remainingLessons,2);
      assert.equal((await balance(plan.id)).availableToBook,1);
      const roster=(await call(teacher,'get','/lessons/'+l.id+'/attendance').expect(200)).body.students;
      assert.deepEqual(roster.map(row=>row.childId).sort(),(type==='ONE_TIME'?[student.id,secondChild.id]:[student.id]).sort());
      await call(teacher,'put','/lessons/'+l.id+'/attendance/'+student.id).send({isPresent:true}).expect(200);
      assert.equal((await balance(plan.id)).remainingLessons,2);
      await call(secondTeacher,'patch',ls).send({status:'COMPLETED'}).expect(403);
      await call(teacher,'patch',ls).send({status:'COMPLETED'}).expect(200);
      await call(teacher,'patch',ls).send({status:'COMPLETED'}).expect(200);
      for(const id of ids) assert.equal((await balance(id)).remainingLessons,1);
      const later={...input,date:'2029-03-20'};
      const booking=(await call(teacher,'post','/schedules/extra').send(later).expect(201)).body;
      await call(teacher,'post','/schedules/extra').send({...input,date:'2029-03-21'}).expect(409);
      await call(teacher,'patch','/schedules/extra/'+booking.id).send({status:'CANCELLED'}).expect(200);
      await call(teacher,'patch',ls).send({status:'PLANNED'}).expect(200);
      for(const id of ids) assert.equal((await balance(id)).remainingLessons,2);
      await call(teacher,'patch',ls).send({status:'CANCELLED'}).expect(200);
    }
    console.log('PASS personal tariffs, teacher isolation, individual/group bookings, roster, reservations, completion, replay and cancellation.');

    console.log(
      'PASS billing HTTP tests: migrations, tariff uniqueness, monthly issue, discounts, extra plans, payments, retries, concurrent collection, balances and permissions.',
    );
  } finally {
    try {
      if (app) await app.close();
      await db.$disconnect();
    } finally {
      await sql.query('ROLLBACK');
      await sql.query('DROP SCHEMA ' + schema + ' CASCADE');
      await sql.end();
    }
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
